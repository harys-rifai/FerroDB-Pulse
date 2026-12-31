# FerroDB Pulse

FerroDB Pulse is a multi-database monitoring application built with **Rust, Axum, Tokio, SQLx, PostgreSQL, Redis, and Dioxus Web**. The Rust workspace is now the application entry point; the former JavaScript files are retained only as migration fallback and are not started by `run.sh`.

## Workspace

```text
ferrodb-pulse/
├── shared/       # Shared Rust DTOs and API models
├── backend/      # Axum API, PostgreSQL persistence, auth, metric collector
├── frontend/     # Dioxus Web client
├── run.sh        # Builds Dioxus Web and starts the Rust backend
└── .env          # Local settings; never commit this file
```

## Prerequisites

- Rust stable (`rustup` and `cargo`)
- PostgreSQL reachable through `DATABASE_URL`
- Git Bash on Windows to run `sh run.sh`
- Redis is optional; PostgreSQL remains the source of truth when Redis is unavailable

`run.sh` installs the WebAssembly target and Dioxus CLI when missing, generates local JWT/encryption keys if needed, builds the Dioxus client, and starts the Axum server.

## Configuration

Create `.env` from `.env.example`, then set `DATABASE_URL` and any non-default Redis/server settings. The script generates `JWT_SECRET` and `CREDENTIAL_ENCRYPTION_KEY` locally when absent. `.env` is ignored by Git.

The Node.js monitoring runtime (`npm start`) polls active targets every `POLL_INTERVAL_SECONDS` (10 seconds by default). Target usernames and passwords are stored separately in `master.database_credentials`; passwords are encrypted with AES-256-GCM using `CREDENTIAL_ENCRYPTION_KEY` and are never included in application-state responses. Configure credentials from each database's Edit form. The latest sample and any connection error are stored in `resource.database_monitoring_status` and exposed by `GET /api/v1/databases/live`. A target without required credentials is shown as degraded; failed connections are shown as down. The Refresh button performs an immediate probe.

The collector uses read-only engine status queries for PostgreSQL, Redis, MySQL/MariaDB, MongoDB, SQL Server, and Oracle. The local FerroDB PostgreSQL target can reuse `DATABASE_URL` when its host, port, and database match. Back up `CREDENTIAL_ENCRYPTION_KEY`: stored target passwords cannot be decrypted if the key is lost or changed.

## Run

```sh
sh run.sh
```

The app defaults to `http://localhost:8080`; configure `PORT` or `APP_PORT` to change it. A healthy Rust instance already running on that port is detected rather than duplicated. A different service occupying the port is reported without being stopped.

For manual builds:

```sh
rustup target add wasm32-unknown-unknown
cargo install dioxus-cli --version 0.7.3 --locked
cd frontend && dx build --platform web --release
cd .. && cargo run -p ferrodb-backend
```

## Rust API

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/v1/health` | Backend health and version |
| GET | `/api/v1/version` | Application version |
| POST | `/api/v1/auth/login` | Argon2id password verification and JWT issue |
| GET | `/api/v1/auth/me` | Current authenticated user |
| POST | `/api/v1/auth/logout` | Revoke the access token |
| GET | `/api/v1/databases` | Authenticated database inventory |
| GET | `/api/v1/users` | Admin-only user list |
| GET | `/api/v1/metrics/postgres?range=1h` | Live app-PostgreSQL metric history |

Legacy plaintext user passwords are migrated to Argon2id hashes at Rust startup and removed from the password column. If the `harys` account does not have a usable hash, it is seeded/reset as an administrator with the previously requested local-development password `1234`.

## Push to GitHub

```sh
sh push.sh
```

`push.sh` runs the repository's GitHub push helper.
