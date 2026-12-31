#!/bin/sh
set -eu

cd "$(dirname "$0")"

# Resolve port from APP_PORT / PORT env or .env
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

# Avoid starting a second instance when this app is already listening.
node -e '
const expectedVersion = require("./package.json").version;
const port = Number(process.env.PORT || 8080);
const request = http.get({ hostname:"127.0.0.1", port, path:"/api/v1/version", timeout:3000 }, response => {
  let body = "";
  response.setEncoding("utf8");
  response.on("data", chunk => { body += chunk; });
  response.on("end", () => {
    let version;
    try { version = JSON.parse(body).version; } catch {}
    if (response.statusCode === 200 && version === expectedVersion) {
      console.log("FerroDB Pulse is already running at http://localhost:" + port);
      process.exitCode = 0;
      return;
    }
    console.error("Port " + port + " is already in use by a service that is not this FerroDB Pulse version.");
    process.exitCode = 2;
  });
});
request.on("timeout", () => { request.destroy(); process.exitCode = 2; });
request.on("error", error => {
  if (error.code === "ECONNREFUSED") {
    process.exitCode = 1;
    return;
  }
  console.error("Could not check port " + port + ": " + error.message);
  process.exitCode = 2;
});
'
port_check_status=$?
if [ "$port_check_status" -ne 1 ]; then
  exit "$port_check_status"
fi

if [ ! -f .env ]; then
  echo "Missing .env (DATABASE_URL). Copy .env.example and configure DATABASE_URL."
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
  cargo install dioxus-cli --version 0.7.10 --locked
  PATH="${HOME}/.cargo/bin:${PATH}"
  export PATH
fi

(cd frontend && dx build --platform web --release)
export FRONTEND_DIST="${FRONTEND_DIST:-$PWD/target/dx/ferrodb-frontend/release/web/public}"
cargo run -p ferrodb-backend
