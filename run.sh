#!/bin/sh
set -e

cd "$(dirname "$0")"

if [ ! -f .env ]; then
  echo "Missing .env (DATABASE_URL). Create it with: DATABASE_URL=postgres://user:pass@host:5432/db"
  exit 1
fi

if ! command -v cargo >/dev/null 2>&1 || ! command -v rustup >/dev/null 2>&1; then
  echo "Rust is required. Install rustup and the stable toolchain first." >&2
  exit 1
fi

if ! rustup target list --installed | grep -qx 'wasm32-unknown-unknown'; then
  rustup target add wasm32-unknown-unknown
fi

if ! command -v dx >/dev/null 2>&1; then
  cargo install dioxus-cli --version 0.7.3 --locked
  PATH="${HOME}/.cargo/bin:${PATH}"
  export PATH
fi

dx build --platform web --release -p ferrodb-frontend
export FRONTEND_DIST="${FRONTEND_DIST:-$PWD/target/dx/ferrodb-frontend/release/web/public}"
cargo run -p ferrodb-backend
