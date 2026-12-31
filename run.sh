#!/bin/sh
set -eu
cd "$(dirname "$0")"

server_port="${APP_PORT:-}"
if [ -z "$server_port" ]; then
  server_port="$(sed -n 's/^[[:space:]]*APP_PORT[[:space:]]*=[[:space:]]*//p' .env 2>/dev/null | tail -n 1)"
fi
if [ -z "$server_port" ]; then
  server_port="${PORT:-}"
fi
if [ -z "$server_port" ]; then
  server_port="$(sed -n 's/^[[:space:]]*PORT[[:space:]]*=[[:space:]]*//p' .env 2>/dev/null | tail -n 1)"
fi
server_port="${server_port:-8080}"

if response="$(curl -sS --max-time 2 "http://127.0.0.1:${server_port}/api/v1/health" 2>/dev/null)"; then
  case "$response" in
    *'"version":"2.0.0"'*)
      echo "FerroDB Pulse Rust is already running at http://localhost:${server_port}"
      exit 0
      ;;
    *)
      echo "Port ${server_port} is occupied by another application. Stop it or choose another PORT." >&2
      exit 1
      ;;
  esac
fi

if [ ! -f .env ]; then
  echo "Missing .env. Copy .env.example and configure DATABASE_URL."
  exit 1
fi

if ! command -v cargo >/dev/null 2>&1 || ! command -v rustup >/dev/null 2>&1; then
  echo "Rust is required. Install rustup and the stable toolchain first." >&2
  exit 1
fi

if ! rustup target list --installed | grep -qx 'wasm32-unknown-unknown'; then
  rustup target add wasm32-unknown-unknown
fi

ensure_secret() {
  name="$1"
  byte_count="$2"
  if grep -Eq "^${name}=[[:xdigit:]]{$((byte_count * 2))}$" .env; then
    return
  fi
  value="$(od -An -N"${byte_count}" -tx1 /dev/urandom | tr -d ' \n')"
  if [ "${#value}" -ne "$((byte_count * 2))" ]; then
    echo "Could not generate ${name}; configure it manually in .env." >&2
    exit 1
  fi
  if grep -q "^${name}=" .env; then
    sed -i "s|^${name}=.*$|${name}=${value}|" .env
  else
    printf '\n%s=%s\n' "$name" "$value" >> .env
  fi
  echo "Generated a local ${name} in .env."
}

ensure_secret JWT_SECRET 48
ensure_secret CREDENTIAL_ENCRYPTION_KEY 32

if ! command -v dx >/dev/null 2>&1; then
  cargo install dioxus-cli --version 0.7.3 --locked
  PATH="${HOME}/.cargo/bin:${PATH}"
  export PATH
fi

(cd frontend && dx build --platform web --release)
cargo run -p ferrodb-backend
