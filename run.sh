#!/bin/sh
set -eu
cd "$(dirname "$0")"

if [ ! -f .env ]; then
  echo "Missing .env (DATABASE_URL). Create it with: DATABASE_URL=postgres://user:pass@host:5432/db"
  exit 1
fi

# Avoid starting a second instance when this app is already listening.
if node -e '
const http = require("http");
require("dotenv").config();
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
      console.log(`FerroDB Pulse is already running at http://localhost:${port}`);
      process.exitCode = 0;
      return;
    }
    console.error(`Port ${port} is already in use by a service that is not this FerroDB Pulse version.`);
    process.exitCode = 2;
  });
});
request.on("timeout", () => request.destroy(Object.assign(new Error("Port check timed out"), { code:"ETIMEDOUT" })));
request.on("error", error => {
  if (error.code === "ECONNREFUSED") {
    process.exitCode = 1;
    return;
  }
  console.error(`Could not check port ${port}: ${error.message}`);
  process.exitCode = 2;
});
'; then
  exit 0
else
  port_check_status=$?
  if [ "$port_check_status" -ne 1 ]; then
    exit "$port_check_status"
  fi
fi

# Check database connectivity and existing state
node -e "
const {Pool}=require('pg');
require('dotenv').config();
const pool=new Pool({connectionString:process.env.DATABASE_URL});
(async()=>{
  try{
    const r=await pool.query('SELECT 1 AS ok');
    console.log('Database connected:', r.rows[0].ok === 1);
    const t=await pool.query(\"SELECT to_regclass('public.app_state') AS tbl\");
    console.log('app_state table exists:', t.rows[0].tbl !== null);
    if(t.rows[0].tbl){
      const s=await pool.query('SELECT state, updated_at FROM public.app_state WHERE id=1');
      console.log('Stored state exists:', s.rows.length>0, s.rows[0]?.updated_at||'');
    }
  }catch(e){console.error('Database check failed:', e.message);process.exitCode=1;}
  finally{await pool.end();}
})();
"

npm install --no-fund --no-audit
npm run start
