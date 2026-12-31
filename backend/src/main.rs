use std::{env, net::SocketAddr, path::PathBuf, sync::Arc, time::Duration};

use argon2::{
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::{
    extract::{Query, State},
    http::{header::AUTHORIZATION, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use chrono::{DateTime, Utc};
use ferrodb_shared::{
    DatabaseInventory, ErrorDetail, ErrorResponse, LoginRequest, LoginResponse, MetricPoint,
    UserProfile,
};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use rand::rngs::OsRng;
use redis::Client as RedisClient;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::{postgres::PgPoolOptions, FromRow, PgPool, Row};
use sysinfo::System;
use tokio::{net::TcpListener, time::interval};
use tower_http::{services::ServeDir, trace::TraceLayer};
use tracing::{error, info, warn};
use uuid::Uuid;

const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Clone)]
struct AppState {
    pool: PgPool,
    redis: Option<RedisClient>,
    jwt_secret: Arc<Vec<u8>>,
    frontend_dist: PathBuf,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct Claims {
    sub: i64,
    username: String,
    role: String,
    jti: String,
    exp: usize,
    iat: usize,
}

#[derive(FromRow)]
struct AuthRow {
    id: i64,
    full_name: Option<String>,
    username: String,
    email: Option<String>,
    password_hash: Option<String>,
    role: Option<String>,
    status: Option<String>,
    is_active: bool,
    last_login: Option<String>,
}

#[derive(FromRow)]
struct DatabaseRow {
    id: i64,
    name: Option<String>,
    db_name: Option<String>,
    host: Option<String>,
    port: Option<i32>,
    db_type: Option<String>,
    connections: Option<i32>,
    tps: Option<String>,
    status: Option<String>,
    is_saas: Option<bool>,
    is_active: Option<bool>,
}

#[derive(FromRow)]
struct UserRow {
    id: i64,
    full_name: Option<String>,
    username: String,
    email: Option<String>,
    role: Option<String>,
    status: Option<String>,
    last_login: Option<String>,
    is_active: bool,
}

#[derive(FromRow)]
struct MetricRow {
    sampled_at: DateTime<Utc>,
    host_cpu_pct: f64,
    host_memory_pct: f64,
    transactions_per_sec: f64,
    rows_per_sec: f64,
    active_sessions: i32,
    cache_hit_pct: f64,
    database_size_bytes: i64,
}

#[derive(Deserialize)]
struct MetricsQuery {
    range: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MetricsResponse {
    source: MetricsSource,
    current: Option<MetricPoint>,
    metrics: Vec<MetricPoint>,
}

#[derive(Serialize)]
struct MetricsSource {
    #[serde(rename = "type")]
    source_type: &'static str,
    database: String,
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    dotenvy::dotenv().ok();
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "ferrodb_backend=info,tower_http=info".into()),
        )
        .init();

    let database_url = env::var("DATABASE_URL").map_err(|_| "DATABASE_URL is required")?;
    let jwt_secret = env::var("JWT_SECRET").map_err(|_| "JWT_SECRET is required")?;
    if jwt_secret.len() < 32 {
        return Err("JWT_SECRET must contain at least 32 bytes".into());
    }
    let port = env::var("APP_PORT")
        .or_else(|_| env::var("PORT"))
        .unwrap_or_else(|_| "8080".into())
        .parse::<u16>()?;
    let host = env::var("APP_HOST").unwrap_or_else(|_| "0.0.0.0".into());

    let pool = PgPoolOptions::new()
        .max_connections(20)
        .connect(&database_url)
        .await?;
    initialize_database(&pool).await?;
    migrate_user_passwords(&pool).await?;
    seed_admin(&pool).await?;
    sqlx::query(
        "INSERT INTO public.app_versions (version) VALUES ($1) ON CONFLICT (version) DO NOTHING",
    )
    .bind(APP_VERSION)
    .execute(&pool)
    .await?;

    let redis = connect_redis().await;
    let frontend_dist = env::var_os("FRONTEND_DIST")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../frontend/dist"));
    let state = AppState {
        pool: pool.clone(),
        redis,
        jwt_secret: Arc::new(jwt_secret.into_bytes()),
        frontend_dist: frontend_dist.clone(),
    };

    let app = Router::new()
        .route("/api/v1/health", get(health))
        .route("/api/v1/version", get(version))
        .route("/api/v1/auth/login", post(login))
        .route("/api/v1/auth/me", get(me))
        .route("/api/v1/auth/logout", post(logout))
        .route("/api/v1/databases", get(databases))
        .route("/api/v1/users", get(users))
        .route("/api/v1/metrics/postgres", get(postgres_metrics))
        .route("/styles.css", get(stylesheet))
        .fallback_service(
            ServeDir::new(&frontend_dist)
                .append_index_html_on_directories(true)
                .fallback(get(spa_index).with_state(state.clone())),
        )
        .with_state(state)
        .layer(TraceLayer::new_for_http());

    let address: SocketAddr = format!("{host}:{port}").parse()?;
    let listener = TcpListener::bind(address).await?;
    info!(%address, version = APP_VERSION, "FerroDB Pulse Rust backend is ready");
    tokio::spawn(metrics_collector(pool));
    axum::serve(listener, app).await?;
    Ok(())
}

async fn initialize_database(pool: &PgPool) -> Result<(), sqlx::Error> {
    for statement in [
        "CREATE SCHEMA IF NOT EXISTS master",
        "CREATE SCHEMA IF NOT EXISTS resource",
        "CREATE TABLE IF NOT EXISTS master.users (id BIGSERIAL PRIMARY KEY, sort_order INTEGER NOT NULL DEFAULT 0, present_fields TEXT[] NOT NULL DEFAULT '{}', extra_json JSONB NOT NULL DEFAULT '{}'::jsonb, full_name TEXT, username TEXT NOT NULL, email TEXT, password TEXT, password_hash TEXT, role TEXT NOT NULL DEFAULT 'VIEWER', status TEXT NOT NULL DEFAULT 'Active', last_login TEXT, is_active BOOLEAN NOT NULL DEFAULT TRUE)",
        "ALTER TABLE master.users ADD COLUMN IF NOT EXISTS password_hash TEXT",
        "ALTER TABLE master.users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE",
        "CREATE TABLE IF NOT EXISTS master.monitored_databases (id BIGSERIAL PRIMARY KEY, sort_order INTEGER NOT NULL DEFAULT 0, present_fields TEXT[] NOT NULL DEFAULT '{}', extra_json JSONB NOT NULL DEFAULT '{}'::jsonb, name TEXT, db_name TEXT, host TEXT, port INTEGER, db_type TEXT, connections INTEGER, tps TEXT, status TEXT, is_saas BOOLEAN, is_active BOOLEAN, connection_config JSONB NOT NULL DEFAULT '{}'::jsonb)",
        "CREATE TABLE IF NOT EXISTS master.revoked_tokens (jti TEXT PRIMARY KEY, expires_at TIMESTAMPTZ NOT NULL)",
        "CREATE TABLE IF NOT EXISTS public.app_versions (id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, version TEXT NOT NULL UNIQUE, released_at TIMESTAMPTZ NOT NULL DEFAULT NOW())",
        "CREATE TABLE IF NOT EXISTS resource.postgres_metric_samples (id BIGSERIAL PRIMARY KEY, sampled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), host_cpu_pct DOUBLE PRECISION NOT NULL, host_memory_pct DOUBLE PRECISION NOT NULL, host_memory_used_bytes BIGINT NOT NULL, host_memory_total_bytes BIGINT NOT NULL, database_name TEXT NOT NULL, transactions_total BIGINT NOT NULL, rows_processed_total BIGINT NOT NULL, transactions_per_sec DOUBLE PRECISION NOT NULL, rows_per_sec DOUBLE PRECISION NOT NULL, cache_hit_pct DOUBLE PRECISION NOT NULL, active_sessions INTEGER NOT NULL, database_size_bytes BIGINT NOT NULL)",
        "CREATE INDEX IF NOT EXISTS idx_postgres_metric_samples_time ON resource.postgres_metric_samples (sampled_at DESC)",
    ] {
        sqlx::query(statement).execute(pool).await?;
    }
    sqlx::query("UPDATE master.users SET is_active = (status IS NULL OR lower(status) = 'active')")
        .execute(pool)
        .await?;
    Ok(())
}

async fn migrate_user_passwords(pool: &PgPool) -> Result<(), Box<dyn std::error::Error>> {
    let legacy = sqlx::query(
        "SELECT id, password FROM master.users WHERE password_hash IS NULL AND password IS NOT NULL",
    )
    .fetch_all(pool)
    .await?;
    for row in legacy {
        let id: i64 = row.try_get("id")?;
        let password: String = row.try_get("password")?;
        let hash = hash_password(&password)?;
        sqlx::query("UPDATE master.users SET password_hash = $1, password = NULL WHERE id = $2")
            .bind(hash)
            .bind(id)
            .execute(pool)
            .await?;
    }
    sqlx::query(
            "UPDATE master.users SET password = NULL WHERE password_hash IS NOT NULL AND password IS NOT NULL",
    )
    .execute(pool)
    .await?;
    Ok(())
}

async fn seed_admin(pool: &PgPool) -> Result<(), Box<dyn std::error::Error>> {
    let existing: Option<(i64, Option<String>)> = sqlx::query_as(
        "SELECT id, password_hash FROM master.users WHERE lower(username) = 'harys' LIMIT 1",
    )
    .fetch_optional(pool)
    .await?;
    match existing {
        Some((id, existing_hash)) if existing_hash.as_deref().is_none_or(str::is_empty) => {
            let hash = hash_password("1234")?;
            sqlx::query(
                "UPDATE master.users SET password_hash = $1, password = NULL, role = 'ADMIN', status = 'Active', is_active = TRUE WHERE id = $2",
            )
            .bind(hash)
            .bind(id)
            .execute(pool)
            .await?;
        }
        None => {
            let hash = hash_password("1234")?;
            sqlx::query(
                "INSERT INTO master.users (full_name, username, email, password_hash, role, status, is_active) VALUES ('Harys', 'harys', 'harys@ferrodb.local', $1, 'ADMIN', 'Active', TRUE)",
            )
            .bind(hash)
            .execute(pool)
            .await?;
        }
        Some((id, _)) => {
            sqlx::query(
                "UPDATE master.users SET password = NULL, role = 'ADMIN', status = 'Active', is_active = TRUE WHERE id = $1",
            )
            .bind(id)
            .execute(pool)
            .await?;
        }
    }
    Ok(())
}

fn hash_password(password: &str) -> Result<String, std::io::Error> {
    let salt = SaltString::generate(&mut OsRng);
    Ok(Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map_err(|error| std::io::Error::other(error.to_string()))?
        .to_string())
}

async fn connect_redis() -> Option<RedisClient> {
    let redis_url = env::var("REDIS_URL").ok()?;
    let client = match RedisClient::open(redis_url) {
        Ok(client) => client,
        Err(error) => {
            warn!(%error, "Redis cache configuration is invalid; using PostgreSQL only");
            return None;
        }
    };
    match client.get_multiplexed_async_connection().await {
        Ok(_) => {
            info!("Redis cache connected");
            Some(client)
        }
        Err(error) => {
            warn!(%error, "Redis cache unavailable; using PostgreSQL directly");
            None
        }
    }
}

async fn health() -> impl IntoResponse {
    Json(json!({"status":"ok","version":APP_VERSION}))
}

async fn version() -> impl IntoResponse {
    Json(json!({"version":APP_VERSION}))
}

async fn stylesheet() -> impl IntoResponse {
    (
        [("content-type", "text/css; charset=utf-8")],
        include_str!("../../styles.css"),
    )
}

async fn spa_index(State(state): State<AppState>) -> Response {
    match tokio::fs::read(state.frontend_dist.join("index.html")).await {
        Ok(body) => (
            StatusCode::OK,
            [("content-type", "text/html; charset=utf-8")],
            body,
        )
            .into_response(),
        Err(error) => {
            warn!(%error, path = %state.frontend_dist.display(), "Dioxus web bundle is not built");
            (StatusCode::SERVICE_UNAVAILABLE, "Dioxus frontend is not built. Run `dx build --platform web --release` in frontend.").into_response()
        }
    }
}

async fn login(
    State(state): State<AppState>,
    Json(request): Json<LoginRequest>,
) -> Result<Json<LoginResponse>, ApiFailure> {
    if request.username.trim().is_empty() || request.password.is_empty() {
        return Err(ApiFailure::bad_request(
            "INVALID_CREDENTIALS",
            "Username and password are required.",
        ));
    }
    let row = sqlx::query_as::<_, AuthRow>(
        "SELECT id, full_name, username, email, password_hash, role, status, is_active, last_login FROM master.users WHERE lower(username) = lower($1) OR lower(email) = lower($1) LIMIT 1",
    )
    .bind(request.username.trim())
    .fetch_optional(&state.pool)
    .await
    .map_err(ApiFailure::internal)?
    .ok_or_else(|| ApiFailure::unauthorized())?;
    if !row.is_active {
        return Err(ApiFailure::unauthorized());
    }
    let Some(stored_hash) = row.password_hash.as_deref() else {
        return Err(ApiFailure::unauthorized());
    };
    let parsed_hash = PasswordHash::new(stored_hash).map_err(ApiFailure::internal)?;
    Argon2::default()
        .verify_password(request.password.as_bytes(), &parsed_hash)
        .map_err(|_| ApiFailure::unauthorized())?;

    let role = row.role.unwrap_or_else(|| "VIEWER".into());
    let user = UserProfile {
        id: row.id,
        name: row.full_name,
        username: row.username.clone(),
        email: row.email,
        role: role.clone(),
        status: row.status.unwrap_or_else(|| "Active".into()),
        last_login: row.last_login,
    };
    let now = Utc::now().timestamp() as usize;
    let claims = Claims {
        sub: row.id,
        username: row.username,
        role,
        jti: Uuid::new_v4().to_string(),
        iat: now,
        exp: now + 30 * 60,
    };
    let token = encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(&state.jwt_secret),
    )
    .map_err(ApiFailure::internal)?;
    sqlx::query(
        "UPDATE master.users SET last_login = to_char(NOW(), 'YYYY-MM-DD HH24:MI') WHERE id = $1",
    )
    .bind(row.id)
    .execute(&state.pool)
    .await
    .map_err(ApiFailure::internal)?;
    Ok(Json(LoginResponse {
        access_token: token,
        token_type: "Bearer".into(),
        user,
    }))
}

async fn me(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<UserProfile>, ApiFailure> {
    let claims = authenticated_claims(&state, &headers).await?;
    let row = sqlx::query_as::<_, UserRow>(
        "SELECT id, full_name, username, email, role, status, last_login, is_active FROM master.users WHERE id = $1",
    )
    .bind(claims.sub)
    .fetch_optional(&state.pool)
    .await
    .map_err(ApiFailure::internal)?
    .filter(|user| user.is_active)
    .ok_or_else(ApiFailure::unauthorized)?;
    Ok(Json(user_profile(row)))
}

async fn logout(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<StatusCode, ApiFailure> {
    let claims = authenticated_claims(&state, &headers).await?;
    sqlx::query("INSERT INTO master.revoked_tokens (jti, expires_at) VALUES ($1, NOW() + INTERVAL '30 minutes') ON CONFLICT (jti) DO NOTHING")
        .bind(&claims.jti)
        .execute(&state.pool)
        .await
        .map_err(ApiFailure::internal)?;
    if let Some(redis) = &state.redis {
        match redis.get_multiplexed_async_connection().await {
            Ok(mut connection) => {
                if let Err(error) = redis::cmd("SET")
                    .arg(format!("auth:session:{}", claims.jti))
                    .arg("1")
                    .arg("EX")
                    .arg(30 * 60)
                    .query_async::<()>(&mut connection)
                    .await
                {
                    warn!(%error, "JWT revoked in PostgreSQL but Redis cache update failed");
                }
            }
            Err(error) => warn!(%error, "JWT revoked in PostgreSQL; Redis is unavailable"),
        }
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn databases(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<DatabaseInventory>>, ApiFailure> {
    authenticated_claims(&state, &headers).await?;
    let cache_key = "mon:v1:inv:list";
    if let Some(redis) = &state.redis {
        if let Ok(mut connection) = redis.get_multiplexed_async_connection().await {
            if let Ok(Some(cached)) = redis::cmd("GET")
                .arg(cache_key)
                .query_async::<Option<String>>(&mut connection)
                .await
            {
                if let Ok(items) = serde_json::from_str::<Vec<DatabaseInventory>>(&cached) {
                    return Ok(Json(items));
                }
            }
        }
    }
    let rows = sqlx::query_as::<_, DatabaseRow>(
        "SELECT id, name, db_name, host, port, db_type, connections, tps, status, is_saas, is_active FROM master.monitored_databases ORDER BY sort_order, id",
    )
    .fetch_all(&state.pool)
    .await
    .map_err(ApiFailure::internal)?;
    let items: Vec<_> = rows.into_iter().map(database_inventory).collect();
    if let Some(redis) = &state.redis {
        if let Ok(mut connection) = redis.get_multiplexed_async_connection().await {
            let _ = redis::cmd("SET")
                .arg(cache_key)
                .arg(serde_json::to_string(&items).unwrap_or_default())
                .arg("EX")
                .arg(30)
                .query_async::<()>(&mut connection)
                .await;
        }
    }
    Ok(Json(items))
}

async fn users(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<UserProfile>>, ApiFailure> {
    let claims = authenticated_claims(&state, &headers).await?;
    if claims.role != "ADMIN" {
        return Err(ApiFailure::forbidden());
    }
    let rows = sqlx::query_as::<_, UserRow>(
        "SELECT id, full_name, username, email, role, status, last_login, is_active FROM master.users ORDER BY sort_order, id",
    )
    .fetch_all(&state.pool)
    .await
    .map_err(ApiFailure::internal)?;
    Ok(Json(rows.into_iter().map(user_profile).collect()))
}

async fn postgres_metrics(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<MetricsQuery>,
) -> Result<Json<MetricsResponse>, ApiFailure> {
    authenticated_claims(&state, &headers).await?;
    let seconds = match query.range.as_deref().unwrap_or("1h") {
        "1m" => 60,
        "15m" => 900,
        "1h" => 3600,
        "24h" => 86_400,
        "7d" => 604_800,
        "30d" => 2_592_000,
        "90d" => 7_776_000,
        _ => {
            return Err(ApiFailure::bad_request(
                "INVALID_RANGE",
                "Unsupported metrics time range.",
            ))
        }
    };
    let rows = sqlx::query_as::<_, MetricRow>(
        "SELECT sampled_at, host_cpu_pct, host_memory_pct, transactions_per_sec, rows_per_sec, active_sessions, cache_hit_pct, database_size_bytes FROM resource.postgres_metric_samples WHERE sampled_at >= NOW() - ($1 * INTERVAL '1 second') ORDER BY sampled_at DESC LIMIT 5000",
    )
    .bind(seconds)
    .fetch_all(&state.pool)
    .await
    .map_err(ApiFailure::internal)?;
    let metrics: Vec<_> = rows.into_iter().map(metric_point).collect();
    Ok(Json(MetricsResponse {
        source: MetricsSource {
            source_type: "postgresql",
            database: env::var("APP_DATABASE_LABEL")
                .unwrap_or_else(|_| "Application PostgreSQL".into()),
        },
        current: metrics.first().cloned(),
        metrics,
    }))
}

async fn authenticated_claims(state: &AppState, headers: &HeaderMap) -> Result<Claims, ApiFailure> {
    let token = headers
        .get(AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
        .ok_or_else(ApiFailure::unauthorized)?;
    let mut claims = decode::<Claims>(
        token,
        &DecodingKey::from_secret(&state.jwt_secret),
        &Validation::default(),
    )
    .map_err(|_| ApiFailure::unauthorized())?
    .claims;
    let revoked: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM master.revoked_tokens WHERE jti = $1 AND expires_at > NOW())",
    )
    .bind(&claims.jti)
    .fetch_one(&state.pool)
    .await
    .map_err(ApiFailure::internal)?;
    if revoked {
        return Err(ApiFailure::unauthorized());
    }
    let current_role: Option<String> =
        sqlx::query_scalar("SELECT role FROM master.users WHERE id = $1 AND is_active = TRUE")
            .bind(claims.sub)
            .fetch_optional(&state.pool)
            .await
            .map_err(ApiFailure::internal)?;
    claims.role = current_role.ok_or_else(ApiFailure::unauthorized)?;
    Ok(claims)
}

fn user_profile(row: UserRow) -> UserProfile {
    UserProfile {
        id: row.id,
        name: row.full_name,
        username: row.username,
        email: row.email,
        role: row.role.unwrap_or_else(|| "VIEWER".into()),
        status: row.status.unwrap_or_else(|| "Active".into()),
        last_login: row.last_login,
    }
}

fn database_inventory(row: DatabaseRow) -> DatabaseInventory {
    DatabaseInventory {
        id: row.id,
        name: row.name,
        db_name: row.db_name,
        host: row.host,
        port: row.port,
        db_type: row.db_type,
        connections: row.connections,
        tps: row.tps,
        status: row.status,
        is_saas: row.is_saas,
        is_active: row.is_active,
    }
}

fn metric_point(row: MetricRow) -> MetricPoint {
    MetricPoint {
        sampled_at: row.sampled_at.to_rfc3339(),
        host_cpu_pct: row.host_cpu_pct,
        host_memory_pct: row.host_memory_pct,
        transactions_per_sec: row.transactions_per_sec,
        rows_per_sec: row.rows_per_sec,
        active_sessions: row.active_sessions,
        cache_hit_pct: row.cache_hit_pct,
        database_size_bytes: row.database_size_bytes,
    }
}

async fn metrics_collector(pool: PgPool) {
    let mut system = System::new_all();
    let mut ticker = interval(Duration::from_secs(60));
    loop {
        ticker.tick().await;
        system.refresh_cpu_all();
        tokio::time::sleep(Duration::from_millis(250)).await;
        system.refresh_cpu_all();
        system.refresh_memory();
        if let Err(error) = collect_postgres_metrics(&pool, &system).await {
            error!(%error, "Could not collect application PostgreSQL metrics");
        }
    }
}

async fn collect_postgres_metrics(pool: &PgPool, system: &System) -> Result<(), sqlx::Error> {
    let stats = sqlx::query(
        "SELECT COALESCE(SUM(xact_commit + xact_rollback), 0)::BIGINT AS transactions_total, COALESCE(SUM(tup_returned + tup_fetched + tup_inserted + tup_updated + tup_deleted), 0)::BIGINT AS rows_total FROM pg_stat_database WHERE datname = current_database()",
    )
    .fetch_one(pool)
    .await?;
    let transactions_total: i64 = stats.try_get("transactions_total")?;
    let rows_total: i64 = stats.try_get("rows_total")?;
    let active_sessions: i32 =
        sqlx::query_scalar("SELECT COUNT(*)::INTEGER FROM pg_stat_activity WHERE datname = current_database() AND state = 'active'")
            .fetch_one(pool)
            .await?;
    let database_size_bytes: i64 =
        sqlx::query_scalar("SELECT pg_database_size(current_database())")
            .fetch_one(pool)
            .await?;
    let cache_hit_pct: f64 = sqlx::query_scalar(
        "SELECT COALESCE(SUM(blks_hit) * 100.0 / NULLIF(SUM(blks_hit + blks_read), 0), 0)::FLOAT8 FROM pg_stat_database WHERE datname = current_database()",
    )
    .fetch_one(pool)
    .await?;
    let previous = sqlx::query(
        "SELECT sampled_at, transactions_total, rows_processed_total FROM resource.postgres_metric_samples ORDER BY sampled_at DESC LIMIT 1",
    )
    .fetch_optional(pool)
    .await?;
    let mut transactions_per_sec = 0.0;
    let mut rows_per_sec = 0.0;
    if let Some(previous) = previous {
        let sampled_at: DateTime<Utc> = previous.try_get("sampled_at")?;
        let elapsed = (Utc::now() - sampled_at).num_milliseconds().max(1) as f64 / 1000.0;
        let old_transactions: i64 = previous.try_get("transactions_total")?;
        let old_rows: i64 = previous.try_get("rows_processed_total")?;
        transactions_per_sec = (transactions_total - old_transactions).max(0) as f64 / elapsed;
        rows_per_sec = (rows_total - old_rows).max(0) as f64 / elapsed;
    }
    let total_memory = system.total_memory() as i64;
    let used_memory = system.used_memory() as i64;
    let memory_pct = if total_memory > 0 {
        used_memory as f64 * 100.0 / total_memory as f64
    } else {
        0.0
    };
    sqlx::query(
        "INSERT INTO resource.postgres_metric_samples (host_cpu_pct, host_memory_pct, host_memory_used_bytes, host_memory_total_bytes, database_name, transactions_total, rows_processed_total, transactions_per_sec, rows_per_sec, cache_hit_pct, active_sessions, database_size_bytes) VALUES ($1,$2,$3,$4,current_database(),$5,$6,$7,$8,$9,$10,$11)",
    )
    .bind(system.global_cpu_usage() as f64)
    .bind(memory_pct)
    .bind(used_memory)
    .bind(total_memory)
    .bind(transactions_total)
    .bind(rows_total)
    .bind(transactions_per_sec)
    .bind(rows_per_sec)
    .bind(cache_hit_pct)
    .bind(active_sessions)
    .bind(database_size_bytes)
    .execute(pool)
    .await?;
    sqlx::query("DELETE FROM resource.postgres_metric_samples WHERE sampled_at < NOW() - INTERVAL '90 days'")
        .execute(pool)
        .await?;
    Ok(())
}

#[derive(Debug)]
struct ApiFailure {
    status: StatusCode,
    code: &'static str,
    message: String,
}

impl ApiFailure {
    fn bad_request(code: &'static str, message: &str) -> Self {
        Self {
            status: StatusCode::BAD_REQUEST,
            code,
            message: message.into(),
        }
    }

    fn unauthorized() -> Self {
        Self {
            status: StatusCode::UNAUTHORIZED,
            code: "UNAUTHORIZED",
            message: "A valid access token is required.".into(),
        }
    }

    fn forbidden() -> Self {
        Self {
            status: StatusCode::FORBIDDEN,
            code: "FORBIDDEN",
            message: "This action requires the ADMIN role.".into(),
        }
    }

    fn internal(error: impl std::fmt::Display) -> Self {
        error!(%error, "Request failed");
        Self {
            status: StatusCode::INTERNAL_SERVER_ERROR,
            code: "INTERNAL_ERROR",
            message: "The request could not be completed.".into(),
        }
    }
}

impl IntoResponse for ApiFailure {
    fn into_response(self) -> Response {
        let response = ErrorResponse {
            error: ErrorDetail {
                code: self.code.into(),
                message: self.message,
                request_id: format!("req_{}", Uuid::new_v4().simple()),
            },
        };
        (self.status, Json(response)).into_response()
    }
}

#[cfg(test)]
mod tests {
    use super::{database_inventory, DatabaseRow};

    #[test]
    fn database_api_model_keeps_optional_summary_fields() {
        let row = DatabaseRow {
            id: 8,
            name: Some("sessions".into()),
            db_name: None,
            host: Some("localhost".into()),
            port: Some(6379),
            db_type: Some("REDIS".into()),
            connections: Some(4),
            tps: Some("12".into()),
            status: Some("UP".into()),
            is_saas: Some(false),
            is_active: Some(true),
        };
        let item = database_inventory(row);
        assert_eq!(item.id, 8);
        assert_eq!(item.db_type.as_deref(), Some("REDIS"));
        assert_eq!(item.db_name, None);
    }
}
