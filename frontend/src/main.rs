use std::fmt::Write;

use dioxus::prelude::*;
use ferrodb_shared::{
    DatabaseInventory, DatabaseWriteRequest, ErrorResponse, LoginRequest, LoginResponse,
    MetricPoint, UserProfile, UserWriteRequest,
};
use gloo_net::http::{Request, Response};
use gloo_timers::future::TimeoutFuture;
use serde::de::DeserializeOwned;
use wasm_bindgen::JsValue;
use web_sys::{Storage, Window};

const SESSION_KEY: &str = "ferrodb_pulse_access_token";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Page {
    Dashboard,
    Databases,
    Users,
    Alerts,
    Topology,
    Settings,
    Detail,
}

impl Page {
    fn title(self) -> &'static str {
        match self {
            Self::Dashboard => "Overview",
            Self::Databases => "Databases",
            Self::Users => "Users",
            Self::Alerts => "Alerts",
            Self::Topology => "Topology",
            Self::Settings => "Settings",
            Self::Detail => "Database metrics",
        }
    }
}

fn browser_window() -> Option<Window> {
    web_sys::window()
}

fn initial_page_from_path() -> Page {
    let path = browser_window()
        .and_then(|window| window.location().pathname().ok())
        .unwrap_or_default();
    if path.starts_with("/databases/") && path.ends_with("/metrics") {
        Page::Detail
    } else if path.starts_with("/databases") {
        Page::Databases
    } else if path.starts_with("/topology") {
        Page::Topology
    } else if path.starts_with("/users") {
        Page::Users
    } else if path.starts_with("/alerts") {
        Page::Alerts
    } else if path.starts_with("/settings") {
        Page::Settings
    } else {
        Page::Dashboard
    }
}

fn browser_storage() -> Option<Storage> {
    browser_window()?.local_storage().ok().flatten()
}

fn stored_token() -> Option<String> {
    browser_storage()?.get_item(SESSION_KEY).ok().flatten()
}

fn save_token(token: Option<&str>) {
    if let Some(storage) = browser_storage() {
        match token {
            Some(value) => {
                let _ = storage.set_item(SESSION_KEY, value);
            }
            None => {
                let _ = storage.remove_item(SESSION_KEY);
            }
        }
    }
}

fn push_path(path: &str) {
    if let Some(history) = browser_window().and_then(|window| window.history().ok()) {
        let _ = history.push_state_with_url(&JsValue::NULL, "", Some(path));
    }
}

async fn response_json<T: DeserializeOwned>(response: Response) -> Result<T, String> {
    let status = response.status();
    let body = response.text().await.map_err(|error| error.to_string())?;
    if !(200..300).contains(&status) {
        let message = serde_json::from_str::<ErrorResponse>(&body)
            .map(|error| error.error.message)
            .unwrap_or_else(|_| format!("Request failed with HTTP {status}"));
        return Err(message);
    }
    serde_json::from_str(&body).map_err(|error| format!("Invalid API response: {error}"))
}

async fn get_json<T: DeserializeOwned>(path: &str, token: &str) -> Result<T, String> {
    let response = Request::get(path)
        .header("Authorization", &format!("Bearer {token}"))
        .send()
        .await
        .map_err(|error| error.to_string())?;
    response_json(response).await
}

async fn post_json<B: serde::Serialize, T: DeserializeOwned>(
    path: &str,
    body: &B,
) -> Result<T, String> {
    let response = Request::post(path)
        .json(body)
        .map_err(|error| error.to_string())?
        .send()
        .await
        .map_err(|error| error.to_string())?;
    response_json(response).await
}

async fn put_json<B: serde::Serialize, T: DeserializeOwned>(
    path: &str,
    token: &str,
    body: &B,
) -> Result<T, String> {
    let response = Request::put(path)
        .header("Authorization", &format!("Bearer {token}"))
        .json(body)
        .map_err(|error| error.to_string())?
        .send()
        .await
        .map_err(|error| error.to_string())?;
    response_json(response).await
}

async fn delete_request(path: &str, token: &str) -> Result<(), String> {
    let response = Request::delete(path)
        .header("Authorization", &format!("Bearer {token}"))
        .send()
        .await
        .map_err(|error| error.to_string())?;
    let status = response.status();
    if !(200..300).contains(&status) {
        let body = response.text().await.unwrap_or_default();
        let message = serde_json::from_str::<ErrorResponse>(&body)
            .map(|error| error.error.message)
            .unwrap_or_else(|_| format!("Request failed with HTTP {status}"));
        return Err(message);
    }
    Ok(())
}

#[derive(Clone, Debug, PartialEq)]
struct TopoNodeData {
    id: String,
    label: String,
    node_type: String,
    engine: String,
    pos_x: f64,
    pos_y: f64,
    health_status: String,
    open_issues_cnt: i64,
    throughput: i64,
}

#[derive(Clone, Debug, PartialEq)]
struct TopoEdgeData {
    id: String,
    source_node_id: String,
    target_node_id: String,
    status: String,
    latency_ms: f64,
    rps_or_tps: f64,
    pulse_enabled: bool,
}

fn edge_path(edge: &TopoEdgeData, nodes: &[TopoNodeData]) -> String {
    let source = nodes.iter().find(|n| n.id == edge.source_node_id);
    let target = nodes.iter().find(|n| n.id == edge.target_node_id);
    let (Some(source), Some(target)) = (source, target) else {
        return String::new();
    };
    let sx = source.pos_x + 184.0;
    let sy = source.pos_y + 43.0;
    let tx = target.pos_x;
    let ty = target.pos_y + 43.0;
    let bend = 55.0f64.max((tx - sx) * 0.48);
    format!("M {sx} {sy} C {} {} {} {} {} {}", sx + bend, sy, tx - bend, ty, tx, ty)
}

#[component]
fn TopoEdge(edge: TopoEdgeData, nodes: Vec<TopoNodeData>) -> Element {
    let path = edge_path(&edge, &nodes);
    let sx = nodes.iter().find(|n| n.id == edge.source_node_id).map(|n| n.pos_x + 184.0).unwrap_or(0.0);
    let tx = nodes.iter().find(|n| n.id == edge.target_node_id).map(|n| n.pos_x).unwrap_or(0.0);
    let sy = nodes.iter().find(|n| n.id == edge.source_node_id).map(|n| n.pos_y + 43.0).unwrap_or(0.0);
    let ty = nodes.iter().find(|n| n.id == edge.target_node_id).map(|n| n.pos_y + 43.0).unwrap_or(0.0);
    let label_x = (sx + tx) / 2.0;
    let label_y = (sy + ty) / 2.0 - 9.0;
    let dur = if edge.status == "degraded" { "3.2s" } else { "2.2s" };
    rsx! {
        g { class: "topology-edge-group",
            path { id: format!("path-{}", edge.id), class: format!("topology-edge {}", edge.status), d: "{path}" }
            path { class: format!("topology-edge-flow {}", edge.status), d: "{path}" }
            if edge.status != "offline" && edge.pulse_enabled {
                circle { class: "topology-particle", r: "3",
                    animateMotion { dur: "{dur}",
                        mpath { href: format!("#path-{}", edge.id) }
                    }
                }            }
            text { class: "topology-edge-label", x: "{label_x}", y: "{label_y}",
                "{edge.latency_ms:.0} ms · {edge.rps_or_tps:.0}" }
        }
    }
}

#[component]
fn TopoNode(node: TopoNodeData, nodes: Signal<Vec<TopoNodeData>>, dragging: Signal<Option<String>>, drag_start_screen: Signal<(f64, f64)>, hover: Signal<Option<String>>, selected: Signal<Option<String>>) -> Element {
    let id = node.id.clone();
    let down_id = id.clone();
    let hover_id = id.clone();
    let click_id = id.clone();
    let label = node.label.clone();
    let node_type = node.node_type.clone();
    let health_status = node.health_status.clone();
    let icon = match node_type.as_str() {
        "client" => "CL",
        "gateway" => "GW",
        "proxy" => "LB",
        "app" => "APP",
        "api" => "API",
        "db" => {
            let e = node.engine.as_str();
            if e.len() >= 2 { &e[..2] } else { "DB" }
        }
        _ => "•",
    };
    let rate_unit = if node_type == "db" { "ops/s" } else { "throughput" };
    rsx! {
        g { class: format!("topology-node {}", health_status), transform: format!("translate({} {})", node.pos_x, node.pos_y),
            onpointerdown: move |event: Event<PointerData>| {
                dragging.set(Some(down_id.clone()));
                drag_start_screen.set((event.data().client_coordinates().x, event.data().client_coordinates().y));
            },
            onmouseenter: move |_| {
                hover.set(Some(hover_id.clone()));
            },
            onmouseleave: move |_| {
                hover.set(None);
            },
            onclick: move |_| {
                selected.set(Some(click_id.clone()));
            },
            rect { class: "topology-node-card", width: "184", height: "86", rx: "11" }
            circle { class: "topology-node-icon", cx: "25", cy: "25", r: "15" }
            text { class: "topology-node-icon-text", x: "25", y: "29", "{icon}" }
            text { class: "topology-node-label", x: "48", y: "23", "{label}" }
            text { class: "topology-node-type", x: "48", y: "41", "{node_type.to_uppercase()}" }
            circle { class: "topology-health-dot", cx: "15", cy: "68", r: "4" }
            text { class: "topology-node-status", x: "25", y: "72", "{health_status.to_uppercase()}" }
            text { class: "topology-node-rate", x: "176", y: "72", text_anchor: "end", "{node.throughput} {rate_unit}" }
            if node.open_issues_cnt > 0 {
                circle { class: "topology-issue-badge", cx: "168", cy: "17", r: "10" }
                text { class: "topology-issue-count", x: "168", y: "21", text_anchor: "middle", "{node.open_issues_cnt}" }
            }
        }
    }
}

#[component]
fn App() -> Element {
    let mut token = use_signal(stored_token);
    let mut user = use_signal(|| None::<UserProfile>);
    let mut databases = use_signal(Vec::<DatabaseInventory>::new);
    let mut users = use_signal(Vec::<UserProfile>::new);
    let mut metrics = use_signal(Vec::<MetricPoint>::new);
    let mut page = use_signal(initial_page_from_path);
    let mut selected_database = use_signal(|| None::<DatabaseInventory>);
    let mut page_error = use_signal(String::new);
    let mut login_name = use_signal(|| "harys".to_string());
    let mut login_password = use_signal(String::new);
    let mut login_error = use_signal(String::new);
    let mut login_busy = use_signal(|| false);
    let mut profile_open = use_signal(|| false);
    let mut database_form_open = use_signal(|| false);
    let mut editing_database = use_signal(|| None::<DatabaseInventory>);
    let mut database_form_error = use_signal(String::new);
    let mut database_name_input = use_signal(String::new);
    let mut database_name_in_db_input = use_signal(String::new);
    let mut database_host_input = use_signal(String::new);
    let mut database_port_input = use_signal(|| "5432".to_string());
    let mut database_type_input = use_signal(|| "POSTGRESQL".to_string());
    let mut database_username_input = use_signal(String::new);
    let mut database_password_input = use_signal(String::new);
    let mut database_config_input = use_signal(|| "{}".to_string());
    let mut user_form_open = use_signal(|| false);
    let mut editing_user = use_signal(|| None::<UserProfile>);
    let mut user_form_error = use_signal(String::new);
    let mut user_name_input = use_signal(String::new);
    let mut username_input = use_signal(String::new);
    let mut user_email_input = use_signal(String::new);
    let mut user_role_input = use_signal(|| "VIEWER".to_string());
    let mut user_status_input = use_signal(|| "Active".to_string());
    let mut user_password_input = use_signal(String::new);
    let mut topology_nodes = use_signal(Vec::<TopoNodeData>::new);
    let mut topology_edges = use_signal(Vec::<TopoEdgeData>::new);
    let mut topology_name = use_signal(String::new);
    let mut topology_env = use_signal(String::new);
    let mut topology_zoom = use_signal(|| 1.0f64);
    let mut topology_save_status = use_signal(|| "saved".to_string());
    let mut topology_views = use_signal(Vec::<serde_json::Value>::new);
    let mut dragging_id = use_signal(|| Option::<String>::None);
    let mut drag_start_screen = use_signal(|| (0.0f64, 0.0f64));
    let hover_node = use_signal(|| None::<String>);
    let mut selected_node = use_signal(|| None::<String>);

    use_effect(move || {
        let Some(access_token) = token() else {
            user.set(None);
            databases.set(Vec::new());
            users.set(Vec::new());
            return;
        };
        spawn(async move {
            match get_json::<UserProfile>("/api/v1/auth/me", &access_token).await {
                Ok(profile) => {
                    let is_admin = profile.role == "ADMIN";
                    user.set(Some(profile));
                    match get_json::<Vec<DatabaseInventory>>("/api/v1/databases", &access_token)
                        .await
                    {
                        Ok(items) => {
                            let path = browser_window()
                                .and_then(|window| window.location().pathname().ok())
                                .unwrap_or_default();
                            if let Some(id) = path
                                .strip_prefix("/databases/")
                                .and_then(|path| path.strip_suffix("/metrics"))
                                .and_then(|id| id.parse::<i64>().ok())
                            {
                                if let Some(database) =
                                    items.iter().find(|database| database.id == id)
                                {
                                    selected_database.set(Some(database.clone()));
                                    page.set(Page::Detail);
                                }
                            } else {
                                page.set(initial_page_from_path());
                            }
                            databases.set(items);
                        }
                        Err(error) => page_error.set(error),
                    }
                    if is_admin {
                        match get_json::<Vec<UserProfile>>("/api/v1/users", &access_token).await {
                            Ok(items) => users.set(items),
                            Err(error) => page_error.set(error),
                        }
                    }
                }
                Err(_) => {
                    save_token(None);
                    token.set(None);
                    login_error.set("Your session expired. Please sign in again.".into());
                }
            }
        });
    });

    use_resource(move || {
        let access_token = token();
        async move {
            let Some(access_token) = access_token else {
                return;
            };
            if let Ok(response) = get_json::<serde_json::Value>("/api/v1/topology/views", &access_token).await {
                if let Some(items) = response.get("views").and_then(|v| v.as_array()) {
                    topology_views.set(items.to_vec());
                }
            }
            if let Ok(response) = get_json::<serde_json::Value>("/api/v1/topology/views/prod-core", &access_token).await {
                let view = response.get("view");
                if let Some(view) = view {
                    if let Some(name) = view.get("name").and_then(|v| v.as_str()) {
                        topology_name.set(name.to_string());
                    }
                    if let Some(env) = view.get("environment").and_then(|v| v.as_str()) {
                        topology_env.set(env.to_string());
                    }
                    if let Some(nodes) = view.get("nodes").and_then(|v| v.as_array()) {
                        let mut out = Vec::new();
                        for n in nodes {
                            out.push(TopoNodeData {
                                id: n.get("id").and_then(|v| v.as_str()).unwrap_or_default().to_string(),
                                label: n.get("label").and_then(|v| v.as_str()).unwrap_or("Node").to_string(),
                                node_type: n.get("node_type").and_then(|v| v.as_str()).unwrap_or("app").to_string(),
                                engine: n.get("engine").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                                pos_x: n.get("pos_x").and_then(|v| v.as_f64()).unwrap_or(0.0),
                                pos_y: n.get("pos_y").and_then(|v| v.as_f64()).unwrap_or(0.0),
                                health_status: n.get("health_status").and_then(|v| v.as_str()).unwrap_or("unknown").to_string(),
                                open_issues_cnt: n.get("open_issues_cnt").and_then(|v| v.as_i64()).unwrap_or(0),
                                throughput: n.get("metadata_json").and_then(|m| m.get("throughput")).and_then(|v| v.as_i64()).unwrap_or(0),
                            });
                        }
                        topology_nodes.set(out);
                    }
                    if let Some(edges) = view.get("edges").and_then(|v| v.as_array()) {
                        let mut out = Vec::new();
                        for e in edges {
                            out.push(TopoEdgeData {
                                id: e.get("id").and_then(|v| v.as_str()).unwrap_or_default().to_string(),
                                source_node_id: e.get("source_node_id").and_then(|v| v.as_str()).unwrap_or_default().to_string(),
                                target_node_id: e.get("target_node_id").and_then(|v| v.as_str()).unwrap_or_default().to_string(),
                                status: e.get("status").and_then(|v| v.as_str()).unwrap_or("online").to_string(),
                                latency_ms: e.get("latency_ms").and_then(|v| v.as_f64()).unwrap_or(0.0),
                                rps_or_tps: e.get("rps_or_tps").and_then(|v| v.as_f64()).unwrap_or(0.0),
                                pulse_enabled: e.get("pulse_enabled").and_then(|v| v.as_bool()).unwrap_or(true),
                            });
                        }
                        topology_edges.set(out);
                    }
                }
            }
        }
    });

    use_resource(move || {
        let current_page = page();
        let access_token = token();
        let database_id = selected_database().map(|database| database.id);
        async move {
            if current_page != Page::Detail {
                metrics.set(Vec::new());
                return;
            }
            let (Some(access_token), Some(database_id)) = (access_token, database_id) else {
                return;
            };
            loop {
                match get_json::<serde_json::Value>(
                    "/api/v1/metrics/postgres?range=1h",
                    &access_token,
                )
                .await
                {
                    Ok(response) => {
                        let points = response
                            .get("metrics")
                            .cloned()
                            .and_then(|value| {
                                serde_json::from_value::<Vec<MetricPoint>>(value).ok()
                            })
                            .unwrap_or_default();
                        metrics.set(points);
                        page_error.set(String::new());
                    }
                    Err(error) => page_error.set(error),
                }
                let still_selected = selected_database().map(|database| database.id)
                    == Some(database_id)
                    && page() == Page::Detail;
                if !still_selected {
                    return;
                }
                TimeoutFuture::new(10_000).await;
            }
        }
    });

    let profile = user();
    let access_token = token();
    if access_token.is_none() || profile.is_none() {
        return rsx! {
            document::Link { rel: "stylesheet", href: "/styles.css" }
            main { id: "loginPage", class: "login-page",
                section { class: "login-brand", "aria-label": "FerroDB Pulse overview",
                    div { class: "brand-grid" }
                    div { class: "brand-content",
                        div { class: "brand-logo",
                            div { class: "logo-mark pulse-mark", span {} }
                            span { "FerroDB Pulse" }
                        }
                        div { class: "brand-copy",
                            div { class: "live-pill", span {}, " RUST · DIOXUS · POSTGRESQL" }
                            h1 { "One view." br {} em { "Every database." } }
                            p { "Real-time health and performance monitoring across your database fleet." }
                        }
                        div { class: "brand-footer",
                            div { strong { "{databases().len()}" } span { "Databases" } }
                            div { strong { "PostgreSQL" } span { "Storage" } }
                            div { strong { "Rust" } span { "Backend" } }
                        }
                    }
                }
                section { class: "login-form-panel",
                    form {
                        class: "login-card",
                        onsubmit: move |event| {
                            event.prevent_default();
                            if login_busy() { return; }
                            login_busy.set(true);
                            login_error.set(String::new());
                            let request = LoginRequest {
                                username: login_name(),
                                password: login_password(),
                            };
                            spawn(async move {
                                match post_json::<_, LoginResponse>("/api/v1/auth/login", &request).await {
                                    Ok(response) => {
                                        save_token(Some(&response.access_token));
                                        user.set(Some(response.user));
                                        token.set(Some(response.access_token));
                                        page.set(Page::Dashboard);
                                        push_path("/");
                                    }
                                    Err(error) => login_error.set(error),
                                }
                                login_busy.set(false);
                            });
                        },
                        div { class: "mobile-brand",
                            div { class: "logo-mark pulse-mark", span {} }
                            strong { "FerroDB Pulse" }
                        }
                        div { class: "login-heading",
                            h2 { "Welcome back" }
                            p { "Sign in to your monitoring workspace" }
                        }
                        label { class: "field",
                            span { "Username or email" }
                            div { class: "input-wrap",
                                input {
                                    name: "username",
                                    autocomplete: "username",
                                    placeholder: "Enter your username",
                                    value: "{login_name}",
                                    oninput: move |event| login_name.set(event.value()),
                                }
                            }
                        }
                        label { class: "field",
                            span { "Password" }
                            div { class: "input-wrap",
                                input {
                                    name: "password",
                                    r#type: "password",
                                    autocomplete: "current-password",
                                    placeholder: "Enter your password",
                                    value: "{login_password}",
                                    oninput: move |event| login_password.set(event.value()),
                                }
                            }
                        }
                        if !login_error().is_empty() {
                            p { class: "login-error", role: "alert", "{login_error}" }
                        }
                        button { class: "sign-in", r#type: "submit", disabled: login_busy(),
                            span { if login_busy() { "Signing in…" } else { "Sign in" } }
                            span { class: "arrow", "→" }
                        }
                        div { class: "secure-note", "Protected by Argon2id and signed access tokens" }
                    }
                }
            }
        };
    }

    let current_user = profile.unwrap();
    let is_admin = current_user.role == "ADMIN";
    let current_page = page();
    let current_database = selected_database();
    let metric_points = metrics();
    let cpu_line = chart_points(metric_points.iter().map(|point| point.host_cpu_pct), 100.0);
    let memory_line = chart_points(
        metric_points.iter().map(|point| point.host_memory_pct),
        100.0,
    );
    let transaction_line = chart_points(
        metric_points.iter().map(|point| point.transactions_per_sec),
        max_metric(&metric_points, |point| point.transactions_per_sec),
    );
    let row_line = chart_points(
        metric_points.iter().map(|point| point.rows_per_sec),
        max_metric(&metric_points, |point| point.rows_per_sec),
    );

    rsx! {
        document::Link { rel: "stylesheet", href: "/styles.css" }
        main { id: "app", class: "app",
            aside { class: "sidebar",
                div { class: "sidebar-brand",
                    div { class: "logo-mark pulse-mark", span {} }
                    span { "FerroDB" }
                }
                nav { class: "side-nav",
                    NavButton {
                        label: "Overview",
                        target: Page::Dashboard,
                        active: current_page,
                        on_click: move |_| {
                        page.set(Page::Dashboard);
                        push_path("/");
                        }
                    }
                    NavButton {
                        label: "Databases",
                        target: Page::Databases,
                        active: current_page,
                        on_click: move |_| {
                        page.set(Page::Databases);
                        push_path("/databases");
                        }
                    }
                    NavButton {
                        label: "Topology",
                        target: Page::Topology,
                        active: current_page,
                        on_click: move |_| {
                        page.set(Page::Topology);
                        push_path("/topology/prod-core");
                        }
                    }
                    if is_admin {
                        NavButton {
                            label: "Users",
                            target: Page::Users,
                            active: current_page,
                            on_click: move |_| {
                            page.set(Page::Users);
                            push_path("/users");
                            }
                        }
                    }
                    NavButton {
                        label: "Alerts",
                        target: Page::Alerts,
                        active: current_page,
                        on_click: move |_| {
                        page.set(Page::Alerts);
                        push_path("/alerts");
                        }
                    }
                }
                div { class: "sidebar-bottom",
                    NavButton {
                        label: "Settings",
                        target: Page::Settings,
                        active: current_page,
                        on_click: move |_| {
                        page.set(Page::Settings);
                        push_path("/settings");
                        }
                    }
                    button {
                        class: "nav-item",
                        onclick: move |_| {
                            let access_token = token();
                            if let Some(access_token) = access_token {
                                spawn(async move {
                                    let _ = Request::post("/api/v1/auth/logout")
                                        .header("Authorization", &format!("Bearer {access_token}"))
                                        .send()
                                        .await;
                                });
                            }
                            save_token(None);
                            token.set(None);
                            user.set(None);
                            page.set(Page::Dashboard);
                            push_path("/");
                        },
                        span { "↪" }
                        span { "Log out" }
                    }
                }
            }
            section { class: "workspace",
                header { class: "topbar",
                    div { class: "breadcrumbs", span { "Monitoring" } b { "/" } strong { "{current_page.title()}" } }
                    div { class: "topbar-actions",
                        div { class: "system-status", span {}, b { "Rust backend" } small { "PostgreSQL storage" } }
                        div { class: "profile-menu",
                            button {
                                class: "profile-button",
                                aria_expanded: "{profile_open()}",
                                onclick: move |_| profile_open.set(!profile_open()),
                                div { class: "avatar", "{initials(&current_user)}" }
                                div { strong { "{current_user.name.as_deref().unwrap_or(&current_user.username)}" } small { "{current_user.role}" } }
                                span { "⌄" }
                            }
                            if profile_open() {
                                div { class: "profile-dropdown",
                                    button { onclick: move |_| { page.set(Page::Settings); profile_open.set(false); push_path("/settings"); },
                                        span { "Settings" } small { "System preferences" }
                                    }
                                    button { class: "logout-option", onclick: move |_| {
                                        save_token(None);
                                        token.set(None);
                                        user.set(None);
                                        profile_open.set(false);
                                        push_path("/");
                                    }, span { "Log out" } }
                                }
                            }
                        }
                    }
                }
                match current_page {
                    Page::Dashboard | Page::Databases => rsx! {
                        div { class: "page-view",
                            div { class: "page-heading",
                                div { h1 { if current_page == Page::Dashboard { "Database Overview" } else { "Database Inventory" } }
                                    p { "Monitoring data stored in PostgreSQL" }
                                }
                                div { class: "heading-actions",
                                    if is_admin && current_page == Page::Databases {
                                        button { class: "primary-button", onclick: move |_| {
                                            editing_database.set(None);
                                            database_name_input.set(String::new());
                                            database_name_in_db_input.set(String::new());
                                            database_host_input.set(String::new());
                                            database_port_input.set("5432".to_string());
                                            database_type_input.set("POSTGRESQL".to_string());
                                            database_username_input.set(String::new());
                                            database_password_input.set(String::new());
                                            database_config_input.set("{}".to_string());
                                            database_form_error.set(String::new());
                                            database_form_open.set(true);
                                        }, span { "+" } "Add database" }
                                    }
                                    button { class: "secondary-button", onclick: move |_| {
                                        if let Some(access_token) = token() {
                                            spawn(async move {
                                                match get_json::<Vec<DatabaseInventory>>("/api/v1/databases", &access_token).await {
                                                    Ok(items) => databases.set(items),
                                                    Err(error) => page_error.set(error),
                                                }
                                            });
                                        }
                                    }, "Refresh" }
                                }
                            }
                            section { class: "metrics-grid",
                                MetricCard { label: "Monitored databases", value: databases().len().to_string(), detail: "From PostgreSQL inventory" }
                                MetricCard { label: "Application", value: "Rust".to_string(), detail: "Axum API" }
                                MetricCard { label: "Authentication", value: "Argon2id".to_string(), detail: "JWT bearer session" }
                                MetricCard { label: "Cache", value: "Optional".to_string(), detail: "Redis cache can be enabled" }
                            }
                            section { class: "database-panel",
                                div { class: "panel-toolbar", strong { "Database inventory" } }
                                div { class: "table-wrap",
                                    table {
                                        thead { tr {
                                            th { "Database" } th { "Host" } th { "Port" } th { "Engine" }
                                            th { "Connections" } th { "TPS" } th { "Status" } th { "" }
                                        } }
                                        tbody {
                                            for database in databases().iter().cloned() {
                                                tr {
                                                    td { div { class: "db-name",
                                                        div { class: "db-logo", "{engine_icon(database.db_type.as_deref())}" }
                                                        div { strong { "{database.name.as_deref().unwrap_or(\"Unnamed\")}" }
                                                            small { "{database.db_name.as_deref().unwrap_or(\"—\")}" }
                                                        }
                                                    } }
                                                    td { class: "host", "{database.host.as_deref().unwrap_or(\"—\")}" }
                                                    td { "{database.port.unwrap_or_default()}" }
                                                    td { span { class: "engine-badge", "{database.db_type.as_deref().unwrap_or(\"UNKNOWN\")}" } }
                                                    td { "{database.connections.unwrap_or_default()}" }
                                                    td { "{database.tps.as_deref().unwrap_or(\"—\")}" }
                                                    td { span { class: status_class(database.status.as_deref()), "{database.status.as_deref().unwrap_or(\"UNKNOWN\")}" } }
                                                    td { button { class: "table-action",
                                                        onclick: move |_| {
                                                            selected_database.set(Some(database.clone()));
                                                            metrics.set(Vec::new());
                                                            page.set(Page::Detail);
                                                            push_path(&format!("/databases/{}/metrics?range=1h", database.id));
                                                        },
                                                        "Details"
                                                    } }
                                                }
                                            }
                                            if databases().is_empty() {
                                                tr { td { colspan: "8", "No monitored databases are configured." } }
                                            }
                                        }
                                    }
                                }
                            }
                            if !page_error().is_empty() { p { class: "page-error", role: "alert", "{page_error}" } }
                        }
                    },
                    Page::Detail => rsx! {
                        div { class: "page-view",
                            if let Some(database) = current_database.as_ref() {
                                div { class: "page-heading",
                                    div { h1 { "{database.name.as_deref().unwrap_or(\"Database\")}" }
                                        p { "{database.host.as_deref().unwrap_or(\"—\")}:{database.port.unwrap_or_default()} · {database.db_type.as_deref().unwrap_or(\"UNKNOWN\")}" }
                                    }
                                    div { class: "heading-actions",
                                        if is_admin {
                                            button { class: "secondary-button", onclick: move |_| {
                                                if let Some(database) = selected_database() {
                                                    editing_database.set(Some(database.clone()));
                                                    database_name_input.set(database.name.unwrap_or_default());
                                                    database_name_in_db_input.set(database.db_name.unwrap_or_default());
                                                    database_host_input.set(database.host.unwrap_or_default());
                                                    database_port_input.set(database.port.unwrap_or_default().to_string());
                                                    database_type_input.set(database.db_type.unwrap_or_else(|| "POSTGRESQL".to_string()));
                                                    database_username_input.set(String::new());
                                                    database_password_input.set(String::new());
                                                    database_config_input.set(database.config.as_ref()
                                                        .and_then(|config| serde_json::to_string_pretty(config).ok())
                                                        .unwrap_or_else(|| "{}".to_string()));
                                                    database_form_error.set(String::new());
                                                    database_form_open.set(true);
                                                }
                                            }, "Edit database" }
                                            button { class: "table-action danger", onclick: move |_| {
                                                let confirmed = browser_window()
                                                    .and_then(|window| window.confirm_with_message("Delete this database target and its saved credentials?").ok())
                                                    .unwrap_or(false);
                                                if !confirmed { return; }
                                                let Some(database) = selected_database() else { return; };
                                                let Some(access_token) = token() else { return; };
                                                spawn(async move {
                                                    match delete_request(&format!("/api/v1/databases/{}", database.id), &access_token).await {
                                                        Ok(()) => {
                                                            selected_database.set(None);
                                                            page.set(Page::Databases);
                                                            push_path("/databases");
                                                            match get_json::<Vec<DatabaseInventory>>("/api/v1/databases", &access_token).await {
                                                                Ok(items) => databases.set(items),
                                                                Err(error) => page_error.set(error),
                                                            }
                                                        }
                                                        Err(error) => page_error.set(error),
                                                    }
                                                });
                                            }, "Delete" }
                                        }
                                        button { class: "secondary-button", onclick: move |_| {
                                            page.set(Page::Databases);
                                            push_path("/databases");
                                        }, "← Databases" }
                                    }
                                }
                                section { class: "detail-metrics",
                                    DetailStat { label: "Host CPU", value: metric_points.first().map(|point| format!("{:.1}%", point.host_cpu_pct)).unwrap_or_else(|| "—".into()) }
                                    DetailStat { label: "Host memory", value: metric_points.first().map(|point| format!("{:.1}%", point.host_memory_pct)).unwrap_or_else(|| "—".into()) }
                                    DetailStat { label: "Active sessions", value: metric_points.first().map(|point| point.active_sessions.to_string()).unwrap_or_else(|| "—".into()) }
                                    DetailStat { label: "Transactions/s", value: metric_points.first().map(|point| format!("{:.2}", point.transactions_per_sec)).unwrap_or_else(|| "—".into()) }
                                }
                                section { class: "detail-charts",
                                    article { class: "detail-chart-card",
                                        div { class: "chart-card-heading", div { strong { "CPU & memory" } small { "FerroDB host utilization · live sample" } }
                                            span { class: "live-label", "Live" }
                                        }
                                        div { class: "detail-chart-content",
                                            svg { view_box: "0 0 500 160", role: "img", "aria-label": "Live host CPU and memory chart",
                                                polyline { points: "{cpu_line}", fill: "none", stroke: "#1b6b50", stroke_width: "3" }
                                                polyline { points: "{memory_line}", fill: "none", stroke: "#6486b7", stroke_width: "3" }
                                            }
                                            div { class: "chart-legend", span { "CPU" } span { "Memory" } }
                                        }
                                    }
                                    article { class: "detail-chart-card",
                                        div { class: "chart-card-heading", div { strong { "Transactions & queries" } small { "Application PostgreSQL throughput" } }
                                            span { class: "live-label", "Live" }
                                        }
                                        div { class: "detail-chart-content",
                                            svg { view_box: "0 0 500 160", role: "img", "aria-label": "Live PostgreSQL throughput chart",
                                                polyline { points: "{transaction_line}", fill: "none", stroke: "#b47e3f", stroke_width: "3" }
                                                polyline { points: "{row_line}", fill: "none", stroke: "#6486b7", stroke_width: "3" }
                                            }
                                            div { class: "chart-legend", span { "Transactions/s" } span { "Rows processed/s" } }
                                        }
                                    }
                                }
                                if !page_error().is_empty() { p { class: "page-error", role: "alert", "{page_error}" } }
                                p { class: "metric-source-note", "Live resource use is measured on the FerroDB host; throughput is measured from the app PostgreSQL database, not this target database." }
                            } else {
                                p { class: "page-error", "Choose a database from the inventory first." }
                            }
                        }
                    },
                    Page::Users => rsx! {
                        div { class: "page-view",
                            div { class: "page-heading",
                                div { h1 { "User management" } p { "Account roles and access" } }
                                if is_admin {
                                    button { class: "primary-button", onclick: move |_| {
                                        editing_user.set(None);
                                        user_name_input.set(String::new());
                                        username_input.set(String::new());
                                        user_email_input.set(String::new());
                                        user_role_input.set("VIEWER".to_string());
                                        user_status_input.set("Active".to_string());
                                        user_password_input.set(String::new());
                                        user_form_error.set(String::new());
                                        user_form_open.set(true);
                                    }, span { "+" } "Add user" }
                                }
                            }
                            if is_admin {
                                section { class: "database-panel",
                                    div { class: "table-wrap",
                                        table {
                                            thead { tr { th { "Name" } th { "Username" } th { "Email" } th { "Role" } th { "Status" } th { "Last login" } th { "Actions" } } }
                                            tbody { for item in users().iter().cloned() {
                                                tr {
                                                    td { "{item.name.as_deref().unwrap_or(\"—\")}" }
                                                    td { "{item.username}" }
                                                    td { "{item.email.as_deref().unwrap_or(\"—\")}" }
                                                    td { span { class: if item.role == "ADMIN" { "role-badge admin" } else if item.role == "DBA" { "role-badge dba" } else { "role-badge viewer" }, "{item.role}" } }
                                                    td { "{item.status}" }
                                                    td { "{item.last_login.as_deref().unwrap_or(\"Never\")}" }
                                                    td { button { class: "table-action", onclick: move |_| {
                                                        editing_user.set(Some(item.clone()));
                                                        user_name_input.set(item.name.clone().unwrap_or_default());
                                                        username_input.set(item.username.clone());
                                                        user_email_input.set(item.email.clone().unwrap_or_default());
                                                        user_role_input.set(item.role.clone());
                                                        user_status_input.set(item.status.clone());
                                                        user_password_input.set(String::new());
                                                        user_form_error.set(String::new());
                                                        user_form_open.set(true);
                                                    }, "Edit" } }
                                                }
                                            } }
                                        }
                                    }
                                }
                            } else { p { role: "alert", "Administrator access is required." } }
                        }
                    },
                    Page::Alerts => rsx! {
                        div { class: "page-view",
                            div { class: "page-heading", div { h1 { "Alerts" } p { "Alert events and rules" } } }
                            section { class: "database-panel", div { class: "panel-toolbar", strong { "Alert event collection is being migrated" } }
                                p { class: "empty-state", "Alert rules and events remain stored in PostgreSQL. The Rust API migration for managing them is the next step." }
                            }
                        }
                    },
                    Page::Topology => rsx! {
                        div { class: "page-view",
                            div { class: "page-heading topology-heading",
                                div { h1 { "Topology" } p { "Production service graph" } }
                                div { class: "topology-toolbar",
                                    span { class: "topology-zoom", "{topology_zoom() * 100.0:.0}%" }
                                    button { class: "secondary-button", onclick: move |_| { let z = topology_zoom(); topology_zoom.set((z - 0.1).max(0.5)); }, "−" }
                                    button { class: "secondary-button", onclick: move |_| { let z = topology_zoom(); topology_zoom.set((z + 0.1).min(2.0)); }, "+" }
                                    button { class: "secondary-button", onclick: move |_| topology_zoom.set(1.0), "Fit to screen" }
                                    button { class: "primary-button management-control", "Auto-layout" }
                                    span { class: "topology-save-state",
                                        { if topology_save_status() == "saving" { "Saving…" } else if topology_save_status() == "unsaved" { "Unsaved" } else { "Saved" } }
                                        i {}
                                    }
                                    { if topology_save_status() == "unsaved" { rsx! {
                                        button { class: "topology-retry", onclick: move |_| topology_save_status.set("saving".to_string()), "Retry" }
                                    } } else { rsx! {} } }
                                }
                            }
                            div { class: "topology-legend",
                                span { i { class: "online" } "Online" }
                                span { i { class: "degraded" } "Degraded" }
                                span { i { class: "offline" } "Offline" }
                                small { "{topology_nodes().len()} nodes · {topology_edges().len()} connections · Scroll to zoom, drag empty space to pan" }
                            }
                            div { class: if selected_node().is_some() { "topology-layout with-drawer" } else { "topology-layout" },
                                section { class: "topology-canvas-panel",
                                    div { class: "topology-canvas-wrap",
                                        svg { class: "topology-canvas", view_box: "0 0 1380 820",
                                            onpointermove: move |event: Event<PointerData>| {
                                                let Some(id) = dragging_id() else { return };
                                                let zoom = topology_zoom();
                                                let (mx, my) = (event.data().client_coordinates().x, event.data().client_coordinates().y);
                                                let (sx, sy) = drag_start_screen();
                                                let dx = (mx - sx) / zoom;
                                                let dy = (my - sy) / zoom;
                                                let mut nodes = topology_nodes();
                                                if let Some(n) = nodes.iter_mut().find(|n| n.id == id) {
                                                    n.pos_x += dx;
                                                    n.pos_y += dy;
                                                }
                                                drag_start_screen.set((mx, my));
                                                topology_nodes.set(nodes);
                                            },
                                            onpointerup: move |_| { dragging_id.set(None); },
                                            onpointerleave: move |_| { dragging_id.set(None); },
                                            defs { pattern { id: "topologyGrid", width: "24", height: "24", pattern_units: "userSpaceOnUse", circle { cx: "1", cy: "1", r: "1", fill: "#dfe8e3" } } }
                                            rect { class: "topology-grid-bg", width: "1380", height: "820", fill: "url(#topologyGrid)" }
                                            g { transform: format!("translate(0 0) scale({})", topology_zoom()),
                                                g { class: "topology-edge-layer",
                                                    for edge in topology_edges() {
                                                        TopoEdge { edge: edge.clone(), nodes: topology_nodes() }
                                                    }
                                                }
                                                g { class: "topology-node-layer",
                                                    for node in topology_nodes() {
                                                        TopoNode { node: node.clone(), nodes: topology_nodes, dragging: dragging_id, drag_start_screen: drag_start_screen, hover: hover_node, selected: selected_node }
                                                    }
                                                }
                                            }
                                        }
                                        if let Some(id) = hover_node() {
                                            if let Some(n) = topology_nodes().iter().find(|n| n.id == id) {
                                                div { class: "topology-tooltip",
                                                    style: format!("left: {}px; top: {}px;", n.pos_x + 190.0, n.pos_y),
                                                    strong { "{n.label}" }
                                                    span { "Health: {n.health_status}" }
                                                    span { "Issues: {n.open_issues_cnt}" }
                                                }
                                            }
                                        }
                                        div { class: "topology-canvas-hint", "Drag nodes to arrange · Changes save automatically" }
                                    }
                                }
                                if let Some(id) = selected_node() {
                                    if let Some(n) = topology_nodes().iter().find(|n| n.id == id).cloned() {
                                        aside { class: "topology-drawer",
                                            div { class: "topology-drawer-head",
                                                div { span { class: "topology-drawer-type", "{n.node_type.to_uppercase()}" } h2 { "{n.label}" } span { class: format!("status {}", n.health_status), "{n.health_status}" } }
                                                button { class: "modal-close", onclick: move |_| selected_node.set(None), "×" }
                                            }
                                            div { class: "topology-drawer-body",
                                                div { class: "topology-drawer-metrics",
                                                    div { small { "Status" } strong { "{n.health_status}" } }
                                                    div { small { "Issues" } strong { "{n.open_issues_cnt}" } }
                                                    div { small { "Throughput" } strong { "{n.throughput}" } }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    },
                    Page::Settings => rsx! {
                        div { class: "page-view",
                            div { class: "page-heading", div { h1 { "Settings" } p { "Runtime and security configuration" } } }
                            section { class: "settings-grid",
                                article { class: "settings-card", h2 { "Application security" }
                                    p { "Access tokens expire after 30 minutes. Passwords are stored with Argon2id hashes." }
                                }
                                article { class: "settings-card", h2 { "Storage" }
                                    p { "PostgreSQL is the source of truth. Redis is an optional cache." }
                                }
                            }
                        }
                    },
                }
                if database_form_open() {
                    div { class: "modal-backdrop",
                        section { class: "modal",
                            header { class: "modal-header",
                                h2 { if editing_database().is_some() { "Edit database" } else { "Add database" } }
                                button { class: "modal-close", r#type: "button", onclick: move |_| database_form_open.set(false), "×" }
                            }
                            form {
                                onsubmit: move |event| {
                                    event.prevent_default();
                                    let port = match database_port_input().parse::<i32>() {
                                        Ok(port) if (1..=65535).contains(&port) => port,
                                        _ => {
                                            database_form_error.set("Port must be a number between 1 and 65535.".into());
                                            return;
                                        }
                                    };
                                    let config = match serde_json::from_str::<serde_json::Value>(&database_config_input()) {
                                        Ok(config) if config.is_object() => config,
                                        _ => {
                                            database_form_error.set("Engine configuration must be a valid JSON object.".into());
                                            return;
                                        }
                                    };
                                    let request = DatabaseWriteRequest {
                                        name: database_name_input().trim().to_string(),
                                        db_name: Some(database_name_in_db_input()),
                                        host: database_host_input().trim().to_string(),
                                        port,
                                        db_type: database_type_input(),
                                        is_saas: Some(editing_database().and_then(|item| item.is_saas).unwrap_or(false)),
                                        is_active: Some(editing_database().and_then(|item| item.is_active).unwrap_or(true)),
                                        config: Some(config),
                                        username: Some(database_username_input()).filter(|value| !value.trim().is_empty()),
                                        password: Some(database_password_input()).filter(|value| !value.is_empty()),
                                    };
                                    let id = editing_database().map(|item| item.id);
                                    let Some(access_token) = token() else {
                                        database_form_error.set("Your session expired. Sign in again.".into());
                                        return;
                                    };
                                    database_form_error.set(String::new());
                                    spawn(async move {
                                        let result = if let Some(id) = id {
                                            put_json::<_, DatabaseInventory>(
                                                &format!("/api/v1/databases/{id}"),
                                                &access_token,
                                                &request,
                                            ).await
                                        } else {
                                            post_json::<_, DatabaseInventory>(
                                                "/api/v1/databases",
                                                &request,
                                            ).await
                                        };
                                        match result {
                                            Ok(_) => {
                                                database_form_open.set(false);
                                                match get_json::<Vec<DatabaseInventory>>("/api/v1/databases", &access_token).await {
                                                    Ok(items) => databases.set(items),
                                                    Err(error) => page_error.set(error),
                                                }
                                            }
                                            Err(error) => database_form_error.set(error),
                                        }
                                    });
                                },
                                div { class: "form-body",
                                    label { class: "form-field", "Display name",
                                        input { required: true, maxlength: "120", value: "{database_name_input}", oninput: move |event| database_name_input.set(event.value()) }
                                    }
                                    label { class: "form-field", "Database name / service",
                                        input { value: "{database_name_in_db_input}", oninput: move |event| database_name_in_db_input.set(event.value()) }
                                    }
                                    label { class: "form-field", "Engine",
                                        select { value: "{database_type_input}", onchange: move |event| database_type_input.set(event.value()),
                                            option { value: "POSTGRESQL", "PostgreSQL" }
                                            option { value: "MYSQL", "MySQL" }
                                            option { value: "MARIADB", "MariaDB" }
                                            option { value: "ORACLE", "Oracle" }
                                            option { value: "SQLSERVER", "SQL Server" }
                                            option { value: "MONGODB", "MongoDB" }
                                            option { value: "REDIS", "Redis" }
                                        }
                                    }
                                    label { class: "form-field", "Host",
                                        input { required: true, maxlength: "255", value: "{database_host_input}", oninput: move |event| database_host_input.set(event.value()) }
                                    }
                                    label { class: "form-field", "Port",
                                        input { required: true, r#type: "number", min: "1", max: "65535", value: "{database_port_input}", oninput: move |event| database_port_input.set(event.value()) }
                                    }
                                    label { class: "form-field", "Username",
                                        input { autocomplete: "off", value: "{database_username_input}", oninput: move |event| database_username_input.set(event.value()) }
                                    }
                                    label { class: "form-field", "Password",
                                        input { r#type: "password", autocomplete: "new-password", placeholder: "Blank keeps saved credentials", value: "{database_password_input}", oninput: move |event| database_password_input.set(event.value()) }
                                    }
                                    label { class: "form-field full", "Engine configuration (JSON)",
                                        textarea { value: "{database_config_input}", rows: "4", oninput: move |event| database_config_input.set(event.value()) }
                                    }
                                }
                                if !database_form_error().is_empty() {
                                    p { class: "page-error", role: "alert", "{database_form_error}" }
                                }
                                footer { class: "modal-footer",
                                    button { class: "cancel", r#type: "button", onclick: move |_| database_form_open.set(false), "Cancel" }
                                    button { class: "save", r#type: "submit", "Save database" }
                                }
                            }
                        }
                        if user_form_open() {
                            div { class: "modal-backdrop",
                                section { class: "modal",
                                    header { class: "modal-header",
                                        h2 { if editing_user().is_some() { "Edit user" } else { "Add user" } }
                                        button { class: "modal-close", r#type: "button", onclick: move |_| user_form_open.set(false), "×" }
                                    }
                                    form {
                                        onsubmit: move |event| {
                                            event.prevent_default();
                                            let request = UserWriteRequest {
                                                name: Some(user_name_input()).filter(|value| !value.trim().is_empty()),
                                                username: username_input().trim().to_string(),
                                                email: Some(user_email_input()).filter(|value| !value.trim().is_empty()),
                                                role: user_role_input(),
                                                status: user_status_input(),
                                                password: Some(user_password_input()).filter(|value| !value.is_empty()),
                                            };
                                            let id = editing_user().map(|item| item.id);
                                            let Some(access_token) = token() else {
                                                user_form_error.set("Your session expired. Sign in again.".into());
                                                return;
                                            };
                                            user_form_error.set(String::new());
                                            spawn(async move {
                                                let result = if let Some(id) = id {
                                                    put_json::<_, UserProfile>(
                                                        &format!("/api/v1/users/{id}"),
                                                        &access_token,
                                                        &request,
                                                    ).await
                                                } else {
                                                    post_json::<_, UserProfile>(
                                                        "/api/v1/users",
                                                        &request,
                                                    ).await
                                                };
                                                match result {
                                                    Ok(_) => {
                                                        user_form_open.set(false);
                                                        match get_json::<Vec<UserProfile>>("/api/v1/users", &access_token).await {
                                                            Ok(items) => users.set(items),
                                                            Err(error) => page_error.set(error),
                                                        }
                                                    }
                                                    Err(error) => user_form_error.set(error),
                                                }
                                            });
                                        },
                                        div { class: "form-body",
                                            label { class: "form-field", "Full name",
                                                input { value: "{user_name_input}", oninput: move |event| user_name_input.set(event.value()) }
                                            }
                                            label { class: "form-field", "Username",
                                                input { required: true, minlength: "2", maxlength: "64", autocomplete: "username", value: "{username_input}", oninput: move |event| username_input.set(event.value()) }
                                            }
                                            label { class: "form-field", "Email",
                                                input { r#type: "email", value: "{user_email_input}", oninput: move |event| user_email_input.set(event.value()) }
                                            }
                                            label { class: "form-field", "Role",
                                                select { value: "{user_role_input}", onchange: move |event| user_role_input.set(event.value()),
                                                    option { value: "VIEWER", "Viewer" }
                                                    option { value: "DBA", "Database administrator" }
                                                    option { value: "ADMIN", "Administrator" }
                                                }
                                            }
                                            label { class: "form-field", "Status",
                                                select { value: "{user_status_input}", onchange: move |event| user_status_input.set(event.value()),
                                                    option { value: "Active", "Active" }
                                                    option { value: "Inactive", "Inactive" }
                                                }
                                            }
                                            label { class: "form-field", "Password",
                                                input { r#type: "password", minlength: "4", required: editing_user().is_none(), autocomplete: "new-password", placeholder: if editing_user().is_some() { "Leave blank to keep current" } else { "At least four characters" }, value: "{user_password_input}", oninput: move |event| user_password_input.set(event.value()) }
                                            }
                                        }
                                        if !user_form_error().is_empty() {
                                            p { class: "page-error", role: "alert", "{user_form_error}" }
                                        }
                                        footer { class: "modal-footer",
                                            if let Some(edit_user) = editing_user() {
                                                button { class: "cancel", r#type: "button", onclick: move |_| {
                                                    let confirmed = browser_window()
                                                        .and_then(|window| window.confirm_with_message("Delete this user account?").ok())
                                                        .unwrap_or(false);
                                                    if !confirmed { return; }
                                                    let Some(access_token) = token() else { return; };
                                                    let id = edit_user.id;
                                                    spawn(async move {
                                                        match delete_request(&format!("/api/v1/users/{id}"), &access_token).await {
                                                            Ok(()) => {
                                                                user_form_open.set(false);
                                                                match get_json::<Vec<UserProfile>>("/api/v1/users", &access_token).await {
                                                                    Ok(items) => users.set(items),
                                                                    Err(error) => page_error.set(error),
                                                                }
                                                            }
                                                            Err(error) => user_form_error.set(error),
                                                        }
                                                    });
                                                }, "Delete" }
                                            }
                                            button { class: "cancel", r#type: "button", onclick: move |_| user_form_open.set(false), "Cancel" }
                                            button { class: "save", r#type: "submit", "Save user" }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

fn nav_icon(target: Page) -> Element {
    match target {
        Page::Dashboard => rsx! {
            svg { view_box: "0 0 24 24",
                rect { x: "3", y: "3", width: "7", height: "7", rx: "1" }
                rect { x: "14", y: "3", width: "7", height: "7", rx: "1" }
                rect { x: "3", y: "14", width: "7", height: "7", rx: "1" }
                rect { x: "14", y: "14", width: "7", height: "7", rx: "1" }
            }
        },
        Page::Databases => rsx! {
            svg { view_box: "0 0 24 24",
                ellipse { cx: "12", cy: "5", rx: "8", ry: "3" }
                path { d: "M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" }
            }
        },
        Page::Topology => rsx! {
            svg { view_box: "0 0 24 24",
                circle { cx: "5", cy: "6", r: "2" }
                circle { cx: "19", cy: "6", r: "2" }
                circle { cx: "12", cy: "18", r: "2" }
                path { d: "M7 7l3.5 9M17 7l-3.5 9M7 6h10" }
            }
        },
        Page::Users => rsx! {
            svg { view_box: "0 0 24 24",
                path { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" }
            }
        },
        Page::Alerts => rsx! {
            svg { view_box: "0 0 24 24",
                path { d: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4" }
            }
        },
        Page::Settings => rsx! {
            svg { view_box: "0 0 24 24",
                circle { cx: "12", cy: "12", r: "3" }
                path { d: "M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-1.42 1.42-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.04 1.56V20h-2v-.48A1.7 1.7 0 0 0 12.34 18a1.7 1.7 0 0 0-1.88.34l-.06.06-1.42-1.42.06-.06A1.7 1.7 0 0 0 9.38 15a1.7 1.7 0 0 0-1.56-1.04H7.3v-2h.52A1.7 1.7 0 0 0 9.38 10a1.7 1.7 0 0 0-.34-1.88l-.06-.06 1.42-1.42.06.06A1.7 1.7 0 0 0 12.34 7a1.7 1.7 0 0 0 1.06-1.56V5h2v.44A1.7 1.7 0 0 0 16.44 7a1.7 1.7 0 0 0 1.88-.34l.06-.06 1.42 1.42-.06.06A1.7 1.7 0 0 0 19.38 10a1.7 1.7 0 0 0 1.56 1.04h.46v2h-.46A1.7 1.7 0 0 0 19.4 15Z" }
            }
        },
        Page::Detail => rsx! { svg {} },
    }
}

#[component]
fn NavButton(
    label: &'static str,
    target: Page,
    active: Page,
    on_click: EventHandler<()>,
) -> Element {
    rsx! {
        button {
            class: if target == active { "nav-item active" } else { "nav-item" },
            onclick: move |_| on_click.call(()),
            {nav_icon(target)}
            span { "{label}" }
        }
    }
}

fn metric_color(label: &str) -> &'static str {
    match label {
        "Monitored databases" => "green",
        "Application" => "blue",
        "Authentication" => "purple",
        "Cache" => "amber",
        _ => "green",
    }
}

fn metric_icon_variant(label: &str) -> Element {
    match label {
        "Monitored databases" => rsx! {
            svg { view_box: "0 0 24 24",
                ellipse { cx: "12", cy: "5", rx: "8", ry: "3" }
                path { d: "M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" }
            }
        },
        "Application" => rsx! { svg { view_box: "0 0 24 24", path { d: "M3 12h4l3-7 4 14 3-7h4" } } },
        "Authentication" => rsx! { svg { view_box: "0 0 24 24", path { d: "M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11ZM9 12l2 2 4-4" } } },
        "Cache" => rsx! { svg { view_box: "0 0 24 24", path { d: "M12 3L3.5 7.2 12 11l8.5-3.8L12 3Zm-8.5 7v5L12 19l8.5-4v-5L12 14l-8.5-4Zm0 6.7V21l8.5 2 8.5-2v-4.3L12 21l-8.5-4.3ZM8 9.2l4 1.8 4-1.8-4-1.8-4 1.8Zm0 6.5l4 1.8 4-1.8-4-1.8-4 1.8Z" } } },
        _ => rsx! { svg { view_box: "0 0 24 24", path { d: "M12 2L2 7l10 5 10-5-10-5ZM2 17l10 5 10-5M2 12l10 5 10-5" } } },
    }
}

#[component]
fn MetricCard(label: &'static str, value: String, detail: &'static str) -> Element {
    let trend_color = match detail {
        "From PostgreSQL inventory" => "up",
        _ => "up",
    };
    rsx! {
        article { class: "metric-card",
            div { class: "metric-head",
                span { class: format!("metric-icon {}", metric_color(label)), {metric_icon_variant(label)} }
                span { class: format!("trend {}", trend_color), "{detail}" }
            }
            div { class: "metric-value", "{value}" }
            div { class: "metric-label", "{label}" }
        }
    }
}

#[component]
fn DetailStat(label: &'static str, value: String) -> Element {
    rsx! {
        article { span { "{label}" } strong { "{value}" } small { "Live app metric" } }
    }
}

fn status_class(status: Option<&str>) -> &'static str {
    match status.unwrap_or_default().to_ascii_uppercase().as_str() {
        "UP" | "ONLINE" => "status up",
        "DEGRADED" => "status degraded",
        "DOWN" | "OFFLINE" => "status down",
        _ => "status",
    }
}

fn engine_icon(engine: Option<&str>) -> &'static str {
    match engine.unwrap_or_default().to_ascii_uppercase().as_str() {
        "POSTGRES" | "POSTGRESQL" => "PG",
        "REDIS" => "RE",
        "ORACLE" => "OR",
        "MONGODB" => "MO",
        "SQLSERVER" => "MS",
        "MYSQL" | "MARIADB" => "MY",
        _ => "DB",
    }
}

fn initials(user: &UserProfile) -> String {
    user.name
        .as_deref()
        .unwrap_or(&user.username)
        .split_whitespace()
        .filter_map(|part| part.chars().next())
        .take(2)
        .collect::<String>()
        .to_uppercase()
}

fn max_metric(points: &[MetricPoint], get_value: impl Fn(&MetricPoint) -> f64) -> f64 {
    points.iter().map(get_value).fold(1.0, f64::max)
}

fn chart_points(values: impl Iterator<Item = f64>, maximum: f64) -> String {
    let values: Vec<_> = values.collect();
    if values.is_empty() {
        return "0,150 500,150".into();
    }
    let denominator = values.len().saturating_sub(1).max(1) as f64;
    let mut output = String::new();
    for (index, value) in values.iter().rev().enumerate() {
        let x = index as f64 / denominator * 500.0;
        let y = 150.0 - value.max(0.0).min(maximum) / maximum.max(1.0) * 140.0;
        let _ = write!(output, "{x:.1},{y:.1} ");
    }
    output
}

fn main() {
    dioxus::launch(App);
}
