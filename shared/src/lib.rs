use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseInventory {
    pub id: i64,
    pub name: Option<String>,
    pub db_name: Option<String>,
    pub host: Option<String>,
    pub port: Option<i32>,
    #[serde(rename = "type")]
    pub db_type: Option<String>,
    pub connections: Option<i32>,
    pub tps: Option<String>,
    pub status: Option<String>,
    pub is_saas: Option<bool>,
    pub is_active: Option<bool>,
    pub config: Option<Value>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseWriteRequest {
    pub name: String,
    pub db_name: Option<String>,
    pub host: String,
    pub port: i32,
    #[serde(rename = "type")]
    pub db_type: String,
    pub is_saas: Option<bool>,
    pub is_active: Option<bool>,
    pub config: Option<Value>,
    pub username: Option<String>,
    pub password: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserProfile {
    pub id: i64,
    pub name: Option<String>,
    pub username: String,
    pub email: Option<String>,
    pub role: String,
    pub status: String,
    pub last_login: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetricPoint {
    pub sampled_at: String,
    pub host_cpu_pct: f64,
    pub host_memory_pct: f64,
    pub transactions_per_sec: f64,
    pub rows_per_sec: f64,
    pub active_sessions: i32,
    pub cache_hit_pct: f64,
    pub database_size_bytes: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct LoginRequest {
    pub username: String,
    pub password: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserWriteRequest {
    pub name: Option<String>,
    pub username: String,
    pub email: Option<String>,
    pub role: String,
    pub status: String,
    pub password: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginResponse {
    pub access_token: String,
    pub token_type: String,
    pub user: UserProfile,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ErrorResponse {
    pub error: ErrorDetail,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ErrorDetail {
    pub code: String,
    pub message: String,
    pub request_id: String,
}

pub fn sanitize_connection_config(config: &mut Value) {
    match config {
        Value::Object(fields) => {
            fields.retain(|key, _| {
                let key = key.to_ascii_lowercase();
                ![
                    "password",
                    "secret",
                    "token",
                    "credential",
                    "certificate",
                    "wallet",
                ]
                .iter()
                .any(|sensitive| key.contains(sensitive))
            });
            for value in fields.values_mut() {
                sanitize_connection_config(value);
            }
        }
        Value::Array(items) => {
            for value in items {
                sanitize_connection_config(value);
            }
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::sanitize_connection_config;
    use serde_json::json;

    #[test]
    fn removes_secrets_recursively_from_connection_config() {
        let mut config = json!({
            "ssl_mode": "require",
            "password": "secret",
            "nested": [{"api_token": "secret", "timeout": 5}]
        });

        sanitize_connection_config(&mut config);

        assert_eq!(
            config,
            json!({"ssl_mode":"require","nested":[{"timeout":5}]})
        );
    }
}
