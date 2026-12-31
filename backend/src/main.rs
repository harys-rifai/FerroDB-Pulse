use std::{env, net::SocketAddr, path::PathBuf, sync::Arc, time::Duration};

use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use argon2::{
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::{
    extract::{Path, Query, State},
    http::{header::AUTHORIZATION, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{delete, get, post, put},
    Json, Router,
};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use chrono::{DateTime, Utc};
use ferrodb_shared::{
    sanitize_connection_config, DatabaseInventory, DatabaseWriteRequest, ErrorDetail,
    ErrorResponse, LoginRequest, LoginResponse, MetricPoint, UserProfile, UserWriteRequest,
};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use rand::{rngs::OsRng, RngCore};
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
    credential_key: Arc<Vec<u8>>,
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
    connection_config: Option<serde_json::Value>,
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

#[derive(FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
struct AlertRow {
    id: i64,
    rule_id: Option<String>,
    severity: Option<String>,
    database_name: Option<String>,
    database_id: Option<i64>,
    title: Option<String>,
    message: Option<String>,
    occurred_at: Option<String>,
    metric: Option<String>,
    value: Option<serde_json::Value>,
    state: Option<String>,
    silence_until: Option<String>,
    ack_by: Option<String>,
    ack_at: Option<String>,
}

#[derive(Deserialize)]
struct SilenceRequest {
    seconds: i64,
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
    let credential_key = env::var("CREDENTIAL_ENCRYPTION_KEY")
        .map_err(|_| "CREDENTIAL_ENCRYPTION_KEY is required")?;
    let credential_key = hex::decode(credential_key)?;
    if credential_key.len() != 32 {
        return Err(
            "CREDENTIAL_ENCRYPTION_KEY must be 32 bytes encoded as 64 hex characters".into(),
        );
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
    seed_topology(&pool).await?;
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
        credential_key: Arc::new(credential_key),
        frontend_dist: frontend_dist.clone(),
    };

    let app = Router::new()
        .route("/api/v1/health", get(health))
        .route("/api/v1/version", get(version))
        .route("/api/v1/auth/login", post(login))
        .route("/api/v1/auth/me", get(me))
        .route("/api/v1/auth/logout", post(logout))
        .route("/api/v1/databases", get(databases).post(create_database))
        .route(
            "/api/v1/databases/{id}",
            put(update_database).delete(delete_database),
        )
        .route("/api/v1/users", get(users).post(create_user))
        .route("/api/v1/users/{id}", put(update_user).delete(delete_user))
        .route("/api/v1/alerts", get(alerts))
        .route("/api/v1/alerts/{id}/acknowledge", post(acknowledge_alert))
        .route("/api/v1/alerts/{id}/silence", post(silence_alert))
        .route("/api/v1/topology/views", get(topology_views))
        .route("/api/v1/topology/views/{slug}", get(topology_view))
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
        "ALTER TABLE master.users ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0",
        "ALTER TABLE master.users ADD COLUMN IF NOT EXISTS present_fields TEXT[] NOT NULL DEFAULT '{}'",
        "ALTER TABLE master.users ADD COLUMN IF NOT EXISTS extra_json JSONB NOT NULL DEFAULT '{}'::jsonb",
        "CREATE TABLE IF NOT EXISTS master.monitored_databases (id BIGSERIAL PRIMARY KEY, sort_order INTEGER NOT NULL DEFAULT 0, present_fields TEXT[] NOT NULL DEFAULT '{}', extra_json JSONB NOT NULL DEFAULT '{}'::jsonb, name TEXT, db_name TEXT, host TEXT, port INTEGER, db_type TEXT, connections INTEGER, tps TEXT, status TEXT, is_saas BOOLEAN, is_active BOOLEAN, connection_config JSONB NOT NULL DEFAULT '{}'::jsonb)",
        "ALTER TABLE master.monitored_databases ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0",
        "ALTER TABLE master.monitored_databases ADD COLUMN IF NOT EXISTS present_fields TEXT[] NOT NULL DEFAULT '{}'",
        "ALTER TABLE master.monitored_databases ADD COLUMN IF NOT EXISTS extra_json JSONB NOT NULL DEFAULT '{}'::jsonb",
        "ALTER TABLE master.monitored_databases ADD COLUMN IF NOT EXISTS connection_config JSONB NOT NULL DEFAULT '{}'::jsonb",
        "CREATE SEQUENCE IF NOT EXISTS master.users_id_seq",
        "CREATE SEQUENCE IF NOT EXISTS master.monitored_databases_id_seq",
        "ALTER TABLE master.users ALTER COLUMN id SET DEFAULT nextval('master.users_id_seq')",
        "ALTER TABLE master.monitored_databases ALTER COLUMN id SET DEFAULT nextval('master.monitored_databases_id_seq')",
        "SELECT setval('master.users_id_seq', COALESCE((SELECT MAX(id) FROM master.users), 0) + 1, false)",
        "SELECT setval('master.monitored_databases_id_seq', COALESCE((SELECT MAX(id) FROM master.monitored_databases), 0) + 1, false)",
        "CREATE TABLE IF NOT EXISTS master.database_credentials (database_id BIGINT PRIMARY KEY REFERENCES master.monitored_databases(id) ON DELETE CASCADE, username TEXT, password_ciphertext TEXT NOT NULL, password_nonce TEXT NOT NULL, password_tag TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())",
        "CREATE TABLE IF NOT EXISTS resource.database_monitoring_status (database_id BIGINT PRIMARY KEY REFERENCES master.monitored_databases(id) ON DELETE CASCADE, status TEXT NOT NULL CHECK (status IN ('UP','DOWN','DEGRADED','PAUSED')), connections INTEGER, tps DOUBLE PRECISION, total_counter NUMERIC(30,0), checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), last_error TEXT)",
        "CREATE INDEX IF NOT EXISTS idx_database_monitoring_status_checked_at ON resource.database_monitoring_status(checked_at DESC)",
        "CREATE TABLE IF NOT EXISTS master.alerts (id BIGSERIAL PRIMARY KEY, sort_order INTEGER NOT NULL DEFAULT 0, present_fields TEXT[] NOT NULL DEFAULT '{}', extra_json JSONB NOT NULL DEFAULT '{}'::jsonb, rule_id TEXT, severity TEXT, database_name TEXT, database_id BIGINT, title TEXT, message TEXT, occurred_at TEXT, metric TEXT, value JSONB, state TEXT, silence_until TEXT, ack_by TEXT, ack_at TEXT)",
        "CREATE TABLE IF NOT EXISTS master.alert_rules (id BIGSERIAL PRIMARY KEY, sort_order INTEGER NOT NULL DEFAULT 0, present_fields TEXT[] NOT NULL DEFAULT '{}', extra_json JSONB NOT NULL DEFAULT '{}'::jsonb, name TEXT, metric TEXT, operator TEXT, threshold JSONB, recovery JSONB, severity TEXT, duration_seconds INTEGER, cooldown_seconds INTEGER, enabled BOOLEAN, channels TEXT[])",
        "CREATE TABLE IF NOT EXISTS master.maintenance_windows (id BIGSERIAL PRIMARY KEY, sort_order INTEGER NOT NULL DEFAULT 0, present_fields TEXT[] NOT NULL DEFAULT '{}', extra_json JSONB NOT NULL DEFAULT '{}'::jsonb, database_id BIGINT, reason TEXT, starts_at TEXT, ends_at TEXT)",
        "CREATE TABLE IF NOT EXISTS master.audit_logs (id BIGSERIAL PRIMARY KEY, sort_order INTEGER NOT NULL DEFAULT 0, present_fields TEXT[] NOT NULL DEFAULT '{}', extra_json JSONB NOT NULL DEFAULT '{}'::jsonb, created_at_text TEXT, actor TEXT, action TEXT, target TEXT, detail TEXT, level TEXT)",
        "CREATE TABLE IF NOT EXISTS master.app_settings (setting_key TEXT PRIMARY KEY, setting_json JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())",
        "CREATE TABLE IF NOT EXISTS master.topology_views (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, environment TEXT NOT NULL DEFAULT 'prod', viewport_x DOUBLE PRECISION NOT NULL DEFAULT 0, viewport_y DOUBLE PRECISION NOT NULL DEFAULT 0, viewport_zoom DOUBLE PRECISION NOT NULL DEFAULT 1.0, updated_by UUID, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())",
        "CREATE TABLE IF NOT EXISTS master.topology_nodes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), view_id UUID NOT NULL REFERENCES master.topology_views(id) ON DELETE CASCADE, node_key TEXT NOT NULL, label TEXT NOT NULL, node_type TEXT NOT NULL CHECK (node_type IN ('client','gateway','proxy','app','api','db')), engine TEXT, target_db_id UUID, icon_name TEXT NOT NULL DEFAULT 'database', pos_x DOUBLE PRECISION NOT NULL DEFAULT 0, pos_y DOUBLE PRECISION NOT NULL DEFAULT 0, is_pinned BOOLEAN NOT NULL DEFAULT TRUE, health_status TEXT NOT NULL DEFAULT 'unknown' CHECK (health_status IN ('online','degraded','offline','unknown')), open_issues_cnt INTEGER NOT NULL DEFAULT 0, last_seen_at TIMESTAMPTZ, metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb, updated_by UUID, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE (view_id, node_key))",
        "CREATE TABLE IF NOT EXISTS master.topology_edges (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), view_id UUID NOT NULL REFERENCES master.topology_views(id) ON DELETE CASCADE, source_node_id UUID NOT NULL REFERENCES master.topology_nodes(id) ON DELETE CASCADE, target_node_id UUID NOT NULL REFERENCES master.topology_nodes(id) ON DELETE CASCADE, protocol TEXT NOT NULL DEFAULT 'tcp', direction TEXT NOT NULL DEFAULT 'bidirectional' CHECK (direction IN ('outbound','inbound','bidirectional')), status TEXT NOT NULL DEFAULT 'online' CHECK (status IN ('online','degraded','offline')), latency_ms DOUBLE PRECISION, rps_or_tps DOUBLE PRECISION, rx_bps BIGINT NOT NULL DEFAULT 0, tx_bps BIGINT NOT NULL DEFAULT 0, error_rate_pct DOUBLE PRECISION NOT NULL DEFAULT 0, pulse_enabled BOOLEAN NOT NULL DEFAULT TRUE, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE (view_id, source_node_id, target_node_id, protocol))",
        "CREATE TABLE IF NOT EXISTS resource.topology_layout_history (id BIGSERIAL, view_id UUID NOT NULL, snapshot_json JSONB NOT NULL, changed_by UUID, reason TEXT NOT NULL DEFAULT 'drag_save', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (id, created_at)) PARTITION BY RANGE (created_at)",
        "CREATE TABLE IF NOT EXISTS resource.topology_layout_history_default PARTITION OF resource.topology_layout_history DEFAULT",
        "CREATE INDEX IF NOT EXISTS idx_topo_nodes_view ON master.topology_nodes(view_id)",
        "CREATE INDEX IF NOT EXISTS idx_topo_edges_view ON master.topology_edges(view_id)",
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

async fn seed_topology(pool: &PgPool) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO master.topology_views (slug,name,environment) VALUES ('prod-core','Production Core','prod') ON CONFLICT (slug) DO NOTHING",
    )
    .execute(pool)
    .await?;
    sqlx::query(
        "WITH view AS (SELECT id FROM master.topology_views WHERE slug='prod-core'), nodes(node_key,label,node_type,icon_name,pos_x,pos_y) AS (VALUES ('web-clients','Web clients','client','monitor',80.0,160.0),('api-gateway','API gateway','gateway','shield',300.0,160.0),('ferrodb-app','FerroDB Pulse','app','layers',520.0,160.0),('application-db','Application PostgreSQL','db','database',760.0,160.0)) INSERT INTO master.topology_nodes (view_id,node_key,label,node_type,icon_name,pos_x,pos_y,health_status,metadata_json) SELECT view.id,nodes.node_key,nodes.label,nodes.node_type,nodes.icon_name,nodes.pos_x,nodes.pos_y,'online',jsonb_build_object('throughput',0,'latencyMs',0,'targetDatabaseId',NULL) FROM view CROSS JOIN nodes ON CONFLICT (view_id,node_key) DO NOTHING",
    )
    .execute(pool)
    .await?;
    sqlx::query(
        "WITH view AS (SELECT id FROM master.topology_views WHERE slug='prod-core') INSERT INTO master.topology_edges (view_id,source_node_id,target_node_id,protocol,direction,status,pulse_enabled) SELECT view.id,source.id,target.id,'https','bidirectional','online',TRUE FROM view JOIN master.topology_nodes source ON source.view_id=view.id JOIN master.topology_nodes target ON target.view_id=view.id WHERE (source.node_key,target.node_key) IN (('web-clients','api-gateway'),('api-gateway','ferrodb-app'),('ferrodb-app','application-db')) ON CONFLICT (view_id,source_node_id,target_node_id,protocol) DO NOTHING",
    )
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
        "SELECT id, name, db_name, host, port, db_type, connections, tps, status, is_saas, is_active, connection_config FROM master.monitored_databases ORDER BY sort_order, id",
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

async fn create_database(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<DatabaseWriteRequest>,
) -> Result<(StatusCode, Json<DatabaseInventory>), ApiFailure> {
    let claims = authenticated_claims(&state, &headers).await?;
    require_admin(&claims)?;
    validate_database_input(&request)?;

    let mut config = request.config.clone().unwrap_or_else(|| json!({}));
    sanitize_connection_config(&mut config);
    let mut transaction = state.pool.begin().await.map_err(ApiFailure::internal)?;
    let sort_order: i32 = sqlx::query_scalar(
        "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM master.monitored_databases",
    )
    .fetch_one(&mut *transaction)
    .await
    .map_err(ApiFailure::internal)?;
    let id: i64 = sqlx::query_scalar(
        "INSERT INTO master.monitored_databases (sort_order, present_fields, name, db_name, host, port, db_type, connections, tps, status, is_saas, is_active, connection_config) VALUES ($1, ARRAY['name','dbName','host','port','type','isSaas','isActive','config'], $2, $3, $4, $5, $6, 0, '—', 'UNKNOWN', $7, $8, $9) RETURNING id",
    )
    .bind(sort_order)
    .bind(request.name.trim())
    .bind(request.db_name.as_deref().map(str::trim).filter(|value| !value.is_empty()))
    .bind(request.host.trim())
    .bind(request.port)
    .bind(request.db_type.trim().to_ascii_uppercase())
    .bind(request.is_saas.unwrap_or(false))
    .bind(request.is_active.unwrap_or(true))
    .bind(config)
    .fetch_one(&mut *transaction)
    .await
    .map_err(ApiFailure::internal)?;
    store_database_credentials(&state, &mut transaction, id, &request).await?;
    transaction.commit().await.map_err(ApiFailure::internal)?;

    invalidate_inventory_cache(&state).await;
    let database = load_database(&state.pool, id).await?;
    Ok((StatusCode::CREATED, Json(database)))
}

async fn update_database(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
    Json(request): Json<DatabaseWriteRequest>,
) -> Result<Json<DatabaseInventory>, ApiFailure> {
    let claims = authenticated_claims(&state, &headers).await?;
    require_admin(&claims)?;
    validate_database_input(&request)?;

    let mut config = request.config.clone().unwrap_or_else(|| json!({}));
    sanitize_connection_config(&mut config);
    let mut transaction = state.pool.begin().await.map_err(ApiFailure::internal)?;
    let result = sqlx::query(
        "UPDATE master.monitored_databases SET name=$1, db_name=$2, host=$3, port=$4, db_type=$5, is_saas=$6, is_active=$7, connection_config=$8 WHERE id=$9",
    )
    .bind(request.name.trim())
    .bind(request.db_name.as_deref().map(str::trim).filter(|value| !value.is_empty()))
    .bind(request.host.trim())
    .bind(request.port)
    .bind(request.db_type.trim().to_ascii_uppercase())
    .bind(request.is_saas.unwrap_or(false))
    .bind(request.is_active.unwrap_or(true))
    .bind(config)
    .bind(id)
    .execute(&mut *transaction)
    .await
    .map_err(ApiFailure::internal)?;
    if result.rows_affected() == 0 {
        return Err(ApiFailure::not_found(
            "DATABASE_NOT_FOUND",
            "Database was not found.",
        ));
    }
    store_database_credentials(&state, &mut transaction, id, &request).await?;
    transaction.commit().await.map_err(ApiFailure::internal)?;

    invalidate_inventory_cache(&state).await;
    Ok(Json(load_database(&state.pool, id).await?))
}

async fn delete_database(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> Result<StatusCode, ApiFailure> {
    let claims = authenticated_claims(&state, &headers).await?;
    require_admin(&claims)?;
    let result = sqlx::query("DELETE FROM master.monitored_databases WHERE id=$1")
        .bind(id)
        .execute(&state.pool)
        .await
        .map_err(ApiFailure::internal)?;
    if result.rows_affected() == 0 {
        return Err(ApiFailure::not_found(
            "DATABASE_NOT_FOUND",
            "Database was not found.",
        ));
    }
    invalidate_inventory_cache(&state).await;
    Ok(StatusCode::NO_CONTENT)
}

fn validate_database_input(request: &DatabaseWriteRequest) -> Result<(), ApiFailure> {
    if request
        .config
        .as_ref()
        .is_some_and(|config| !config.is_object())
    {
        return Err(ApiFailure::bad_request(
            "INVALID_DATABASE",
            "Database configuration must be a JSON object.",
        ));
    }
    if request.name.trim().is_empty() || request.name.len() > 120 {
        return Err(ApiFailure::bad_request(
            "INVALID_DATABASE",
            "Database name is required and must be at most 120 characters.",
        ));
    }
    if request.host.trim().is_empty() || request.host.len() > 255 {
        return Err(ApiFailure::bad_request(
            "INVALID_DATABASE",
            "Database host is required and must be at most 255 characters.",
        ));
    }
    if !(1..=65535).contains(&request.port) {
        return Err(ApiFailure::bad_request(
            "INVALID_DATABASE",
            "Database port must be between 1 and 65535.",
        ));
    }
    if ![
        "POSTGRESQL",
        "POSTGRES",
        "MYSQL",
        "MARIADB",
        "ORACLE",
        "SQLSERVER",
        "MONGODB",
        "REDIS",
    ]
    .contains(&request.db_type.trim().to_ascii_uppercase().as_str())
    {
        return Err(ApiFailure::bad_request(
            "INVALID_DATABASE",
            "Unsupported database engine.",
        ));
    }
    if request
        .password
        .as_deref()
        .is_some_and(|password| !password.is_empty())
        && request.username.as_deref().is_none_or(str::is_empty)
    {
        return Err(ApiFailure::bad_request(
            "INVALID_CREDENTIALS",
            "A username is required when a password is provided.",
        ));
    }
    Ok(())
}

async fn store_database_credentials(
    state: &AppState,
    transaction: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    database_id: i64,
    request: &DatabaseWriteRequest,
) -> Result<(), ApiFailure> {
    let Some(password) = request
        .password
        .as_deref()
        .filter(|password| !password.is_empty())
    else {
        return Ok(());
    };
    let cipher =
        Aes256Gcm::new_from_slice(state.credential_key.as_slice()).map_err(ApiFailure::internal)?;
    let mut nonce_bytes = [0u8; 12];
    OsRng.fill_bytes(&mut nonce_bytes);
    let encrypted = cipher
        .encrypt(Nonce::from_slice(&nonce_bytes), password.as_bytes())
        .map_err(ApiFailure::internal)?;
    let split = encrypted.len().saturating_sub(16);
    let (ciphertext, tag) = encrypted.split_at(split);
    sqlx::query(
        "INSERT INTO master.database_credentials (database_id, username, password_ciphertext, password_nonce, password_tag, updated_at) VALUES ($1,$2,$3,$4,$5,NOW()) ON CONFLICT (database_id) DO UPDATE SET username=EXCLUDED.username, password_ciphertext=EXCLUDED.password_ciphertext, password_nonce=EXCLUDED.password_nonce, password_tag=EXCLUDED.password_tag, updated_at=NOW()",
    )
    .bind(database_id)
    .bind(request.username.as_deref().map(str::trim).filter(|value| !value.is_empty()))
    .bind(BASE64.encode(ciphertext))
    .bind(BASE64.encode(nonce_bytes))
    .bind(BASE64.encode(tag))
    .execute(&mut **transaction)
    .await
    .map_err(ApiFailure::internal)?;
    Ok(())
}

async fn load_database(pool: &PgPool, id: i64) -> Result<DatabaseInventory, ApiFailure> {
    let row = sqlx::query_as::<_, DatabaseRow>(
        "SELECT id,name,db_name,host,port,db_type,connections,tps,status,is_saas,is_active,connection_config FROM master.monitored_databases WHERE id=$1",
    )
    .bind(id)
    .fetch_optional(pool)
    .await
    .map_err(ApiFailure::internal)?
    .ok_or_else(|| ApiFailure::not_found("DATABASE_NOT_FOUND", "Database was not found."))?;
    Ok(database_inventory(row))
}

async fn invalidate_inventory_cache(state: &AppState) {
    if let Some(redis) = &state.redis {
        match redis.get_multiplexed_async_connection().await {
            Ok(mut connection) => {
                if let Err(error) = redis::cmd("DEL")
                    .arg("mon:v1:inv:list")
                    .query_async::<i64>(&mut connection)
                    .await
                {
                    warn!(%error, "Could not invalidate the inventory cache");
                }
            }
            Err(error) => warn!(%error, "Could not invalidate the inventory cache"),
        }
    }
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

async fn create_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<UserWriteRequest>,
) -> Result<(StatusCode, Json<UserProfile>), ApiFailure> {
    let claims = authenticated_claims(&state, &headers).await?;
    require_admin(&claims)?;
    validate_user_input(&request, true)?;
    let password = request.password.as_deref().unwrap_or_default();
    let password_hash = hash_password(password).map_err(ApiFailure::internal)?;
    let sort_order: i32 =
        sqlx::query_scalar("SELECT COALESCE(MAX(sort_order), -1) + 1 FROM master.users")
            .fetch_one(&state.pool)
            .await
            .map_err(ApiFailure::internal)?;
    let row = sqlx::query_as::<_, UserRow>(
            "INSERT INTO master.users (sort_order,present_fields,full_name,username,email,password_hash,role,status,is_active) VALUES ($1,ARRAY['name','username','email','role','status'],$2,$3,$4,$5,$6,$7,$8) RETURNING id,full_name,username,email,role,status,last_login,is_active",
        )
        .bind(sort_order)
        .bind(request.name.as_deref().map(str::trim).filter(|value| !value.is_empty()))
        .bind(request.username.trim())
        .bind(request.email.as_deref().map(str::trim).filter(|value| !value.is_empty()))
        .bind(password_hash)
        .bind(request.role.trim().to_ascii_uppercase())
        .bind(normalize_user_status(&request.status))
        .bind(request.status.trim().eq_ignore_ascii_case("active"))
        .fetch_one(&state.pool)
        .await
        .map_err(ApiFailure::internal)?;
    Ok((StatusCode::CREATED, Json(user_profile(row))))
}

async fn update_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
    Json(request): Json<UserWriteRequest>,
) -> Result<Json<UserProfile>, ApiFailure> {
    let claims = authenticated_claims(&state, &headers).await?;
    require_admin(&claims)?;
    validate_user_input(&request, false)?;
    let password_hash = request
        .password
        .as_deref()
        .filter(|password| !password.is_empty())
        .map(hash_password)
        .transpose()
        .map_err(ApiFailure::internal)?;
    let row = sqlx::query_as::<_, UserRow>(
            "UPDATE master.users SET full_name=$1, username=$2, email=$3, role=$4, status=$5, is_active=$6, password_hash=COALESCE($7,password_hash), password=CASE WHEN $7 IS NULL THEN password ELSE NULL END WHERE id=$8 RETURNING id,full_name,username,email,role,status,last_login,is_active",
        )
        .bind(request.name.as_deref().map(str::trim).filter(|value| !value.is_empty()))
        .bind(request.username.trim())
        .bind(request.email.as_deref().map(str::trim).filter(|value| !value.is_empty()))
        .bind(request.role.trim().to_ascii_uppercase())
        .bind(normalize_user_status(&request.status))
        .bind(request.status.trim().eq_ignore_ascii_case("active"))
        .bind(password_hash)
        .bind(id)
        .fetch_optional(&state.pool)
        .await
        .map_err(ApiFailure::internal)?
        .ok_or_else(|| ApiFailure::not_found("USER_NOT_FOUND", "User was not found."))?;
    Ok(Json(user_profile(row)))
}

async fn delete_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> Result<StatusCode, ApiFailure> {
    let claims = authenticated_claims(&state, &headers).await?;
    require_admin(&claims)?;
    if claims.sub == id {
        return Err(ApiFailure::bad_request(
            "CANNOT_DELETE_SELF",
            "You cannot delete your own account.",
        ));
    }
    let mut transaction = state.pool.begin().await.map_err(ApiFailure::internal)?;
    let role: Option<String> =
        sqlx::query_scalar("SELECT role FROM master.users WHERE id=$1 FOR UPDATE")
            .bind(id)
            .fetch_optional(&mut *transaction)
            .await
            .map_err(ApiFailure::internal)?;
    let Some(role) = role else {
        return Err(ApiFailure::not_found(
            "USER_NOT_FOUND",
            "User was not found.",
        ));
    };
    if role.eq_ignore_ascii_case("ADMIN") {
        let active_admins: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM master.users WHERE role='ADMIN' AND is_active=TRUE",
        )
        .fetch_one(&mut *transaction)
        .await
        .map_err(ApiFailure::internal)?;
        let is_active: bool = sqlx::query_scalar("SELECT is_active FROM master.users WHERE id=$1")
            .bind(id)
            .fetch_one(&mut *transaction)
            .await
            .map_err(ApiFailure::internal)?;
        if is_active && active_admins <= 1 {
            return Err(ApiFailure::bad_request(
                "LAST_ADMIN",
                "At least one active administrator must remain.",
            ));
        }
    }
    sqlx::query("DELETE FROM master.users WHERE id=$1")
        .bind(id)
        .execute(&mut *transaction)
        .await
        .map_err(ApiFailure::internal)?;
    transaction.commit().await.map_err(ApiFailure::internal)?;
    Ok(StatusCode::NO_CONTENT)
}

fn validate_user_input(
    request: &UserWriteRequest,
    require_password: bool,
) -> Result<(), ApiFailure> {
    let username = request.username.trim();
    if username.len() < 2
        || username.len() > 64
        || !username
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || "._-".contains(character))
    {
        return Err(ApiFailure::bad_request(
                "INVALID_USER",
                "Username must be 2–64 characters and contain only letters, numbers, dots, underscores, or hyphens.",
            ));
    }
    if !["ADMIN", "DBA", "VIEWER"].contains(&request.role.trim().to_ascii_uppercase().as_str()) {
        return Err(ApiFailure::bad_request(
            "INVALID_USER",
            "Unsupported user role.",
        ));
    }
    if !["ACTIVE", "INACTIVE"].contains(&request.status.trim().to_ascii_uppercase().as_str()) {
        return Err(ApiFailure::bad_request(
            "INVALID_USER",
            "User status must be Active or Inactive.",
        ));
    }
    let password = request.password.as_deref().unwrap_or_default();
    if (require_password || !password.is_empty()) && password.len() < 4 {
        return Err(ApiFailure::bad_request(
            "INVALID_PASSWORD",
            "Password must contain at least four characters.",
        ));
    }
    Ok(())
}

fn normalize_user_status(status: &str) -> &'static str {
    if status.eq_ignore_ascii_case("active") {
        "Active"
    } else {
        "Inactive"
    }
}

fn require_admin(claims: &Claims) -> Result<(), ApiFailure> {
    if claims.role.eq_ignore_ascii_case("ADMIN") {
        Ok(())
    } else {
        Err(ApiFailure::forbidden())
    }
}

async fn alerts(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<AlertRow>>, ApiFailure> {
    authenticated_claims(&state, &headers).await?;
    let rows = sqlx::query_as::<_, AlertRow>(
        "SELECT id,rule_id,severity,database_name,database_id,title,message,occurred_at,metric,value,state,silence_until,ack_by,ack_at FROM master.alerts ORDER BY id DESC LIMIT 500",
    )
    .fetch_all(&state.pool)
    .await
    .map_err(ApiFailure::internal)?;
    Ok(Json(rows))
}

async fn acknowledge_alert(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> Result<StatusCode, ApiFailure> {
    let claims = authenticated_claims(&state, &headers).await?;
    let result = sqlx::query(
        "UPDATE master.alerts SET state='Acknowledged',ack_by=$1,ack_at=to_char(NOW(),'YYYY-MM-DD HH24:MI:SS') WHERE id=$2 AND lower(COALESCE(state,'')) NOT IN ('resolved','silenced')",
    )
    .bind(&claims.username)
    .bind(id)
    .execute(&state.pool)
    .await
    .map_err(ApiFailure::internal)?;
    if result.rows_affected() == 0 {
        return Err(ApiFailure::not_found(
            "ALERT_NOT_FOUND",
            "Active alert was not found.",
        ));
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn silence_alert(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
    Json(request): Json<SilenceRequest>,
) -> Result<StatusCode, ApiFailure> {
    authenticated_claims(&state, &headers).await?;
    if ![900, 3600, 86_400].contains(&request.seconds) {
        return Err(ApiFailure::bad_request(
            "INVALID_SILENCE",
            "Silence duration must be 15 minutes, 1 hour, or 24 hours.",
        ));
    }
    let result = sqlx::query(
        "UPDATE master.alerts SET silence_until=to_char(NOW() + ($1 * INTERVAL '1 second'),'YYYY-MM-DD HH24:MI:SS') WHERE id=$2 AND lower(COALESCE(state,'')) NOT IN ('resolved','silenced')",
    )
    .bind(request.seconds)
    .bind(id)
    .execute(&state.pool)
    .await
    .map_err(ApiFailure::internal)?;
    if result.rows_affected() == 0 {
        return Err(ApiFailure::not_found(
            "ALERT_NOT_FOUND",
            "Active alert was not found.",
        ));
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn topology_views(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<serde_json::Value>, ApiFailure> {
    authenticated_claims(&state, &headers).await?;
    let views = sqlx::query_scalar::<_, serde_json::Value>(
        "SELECT COALESCE(jsonb_agg(jsonb_build_object('slug',slug,'name',name,'environment',environment) ORDER BY name,slug),'[]'::jsonb) FROM master.topology_views",
    )
    .fetch_one(&state.pool)
    .await
    .map_err(ApiFailure::internal)?;
    Ok(Json(json!({"views":views})))
}

async fn topology_view(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(slug): Path<String>,
) -> Result<Json<serde_json::Value>, ApiFailure> {
    authenticated_claims(&state, &headers).await?;
    let view = sqlx::query_scalar::<_, serde_json::Value>(
        "SELECT jsonb_build_object('id',v.id::text,'slug',v.slug,'name',v.name,'environment',v.environment,'viewport',jsonb_build_object('x',v.viewport_x,'y',v.viewport_y,'zoom',v.viewport_zoom),'nodes',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',n.id::text,'node_key',n.node_key,'label',n.label,'node_type',n.node_type,'engine',n.engine,'icon_name',n.icon_name,'pos_x',n.pos_x,'pos_y',n.pos_y,'is_pinned',n.is_pinned,'health_status',n.health_status,'open_issues_cnt',n.open_issues_cnt,'last_seen_at',n.last_seen_at,'metadata_json',n.metadata_json,'targetDatabaseId',n.metadata_json->'targetDatabaseId','updated_at',n.updated_at) ORDER BY n.pos_x,n.pos_y,n.node_key) FROM master.topology_nodes n WHERE n.view_id=v.id),'[]'::jsonb),'edges',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',e.id::text,'source_node_id',e.source_node_id::text,'target_node_id',e.target_node_id::text,'protocol',e.protocol,'direction',e.direction,'status',e.status,'latency_ms',e.latency_ms,'rps_or_tps',e.rps_or_tps,'rx_bps',e.rx_bps,'tx_bps',e.tx_bps,'error_rate_pct',e.error_rate_pct,'pulse_enabled',e.pulse_enabled,'updated_at',e.updated_at) ORDER BY e.id) FROM master.topology_edges e WHERE e.view_id=v.id),'[]'::jsonb)) FROM master.topology_views v WHERE v.slug=$1",
    )
    .bind(slug)
    .fetch_optional(&state.pool)
    .await
    .map_err(ApiFailure::internal)?
    .ok_or_else(|| ApiFailure::not_found("TOPOLOGY_NOT_FOUND", "Topology view was not found."))?;
    Ok(Json(json!({"view":view})))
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
    let mut config = row.connection_config.unwrap_or_else(|| json!({}));
    sanitize_connection_config(&mut config);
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
        config: Some(config),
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

    fn not_found(code: &'static str, message: &str) -> Self {
        Self {
            status: StatusCode::NOT_FOUND,
            code,
            message: message.into(),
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
            connection_config: None,
        };
        let item = database_inventory(row);
        assert_eq!(item.id, 8);
        assert_eq!(item.db_type.as_deref(), Some("REDIS"));
        assert_eq!(item.db_name, None);
    }
}
