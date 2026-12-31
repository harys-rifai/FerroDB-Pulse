require("dotenv").config();

const http = require("http");
const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");

const root = __dirname;
const port = Number(process.env.PORT || 8080);
const appVersion = require("./package.json").version;
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml"
};

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(body));
}

function readJsonBody(req) {
  const maxBytes = 2 * 1024 * 1024;
  return new Promise((resolve, reject) => {
    let body = "";
    let tooLarge = false;
    req.on("data", chunk => {
      if (tooLarge) return;
      body += chunk;
      if (Buffer.byteLength(body) > maxBytes) {
        tooLarge = true;
        const error = new Error("Request body exceeds the 2 MB limit");
        error.statusCode = 413;
        reject(error);
      }
    });
    req.on("end", () => {
      if (tooLarge) return;
      try {
        resolve(JSON.parse(body));
      } catch {
        const error = new Error("Request body must contain valid JSON");
        error.statusCode = 400;
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function isApplicationState(value) {
  return value &&
    typeof value === "object" &&
    Array.isArray(value.databases) &&
    Array.isArray(value.users) &&
    Array.isArray(value.alerts) &&
    Array.isArray(value.alertRules) &&
    Array.isArray(value.maintenanceWindows) &&
    Array.isArray(value.auditLogs) &&
    value.settings &&
    typeof value.settings === "object" &&
    !Array.isArray(value.settings);
}

async function initializeDatabase(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.app_state (
      id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      state JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.app_versions (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      version TEXT NOT NULL UNIQUE,
      released_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(
    "INSERT INTO public.app_versions (version) VALUES ($1) ON CONFLICT (version) DO NOTHING",
    [appVersion]
  );
}

function createServer(pool) {
  return http.createServer(async (req, res) => {
    const requestUrl = new URL(req.url, "http://localhost");
    const requestPath = requestUrl.pathname;

    try {
      if (requestPath === "/api/v1/state" && req.method === "GET") {
        const result = await pool.query("SELECT state FROM public.app_state WHERE id = 1");
        sendJson(res, 200, result.rows[0]?.state ?? null);
        return;
      }

      if (requestPath === "/api/v1/state" && req.method === "PUT") {
        if (!req.headers["content-type"]?.includes("application/json")) {
          sendJson(res, 415, { error: "Content-Type must be application/json" });
          return;
        }
        const state = await readJsonBody(req);
        if (!isApplicationState(state)) {
          sendJson(res, 400, { error: "Application state is missing required collections" });
          return;
        }
        await pool.query(
          `INSERT INTO public.app_state (id, state, updated_at)
           VALUES (1, $1::jsonb, NOW())
           ON CONFLICT (id) DO UPDATE SET state = EXCLUDED.state, updated_at = NOW()`,
          [JSON.stringify(state)]
        );
        sendJson(res, 200, { saved: true });
        return;
      }

      if (requestPath === "/api/v1/version" && req.method === "GET") {
        const result = await pool.query(
          "SELECT version FROM public.app_versions WHERE version = $1",
          [appVersion]
        );
        if (!result.rows[0]) {
          sendJson(res, 503, { error: "No application version is registered" });
          return;
        }
        sendJson(res, 200, { version: result.rows[0].version });
        return;
      }

      if (requestPath.startsWith("/api/")) {
        sendJson(res, 404, { error: "API endpoint not found" });
        return;
      }
    } catch (error) {
      console.error(`Request failed for ${req.method} ${requestPath}:`, error.message);
      if (!res.headersSent) {
        const statusCode = error.statusCode || 500;
        sendJson(res, statusCode, {
          error: statusCode < 500 ? error.message : "Request could not be completed"
        });
      }
      return;
    }

    const appRoute = /^\/databases\/\d+\/metrics$/.test(requestPath);
    const requestedFile = appRoute ? "index.html" : requestPath === "/" ? "index.html" : requestPath;
    const filePath = path.resolve(root, requestedFile.replace(/^[/\\]+/, ""));

    if (!filePath.startsWith(`${root}${path.sep}`) && filePath !== path.join(root, "index.html")) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }

    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      res.writeHead(200, { "Content-Type": types[path.extname(filePath)] || "application/octet-stream" });
      res.end(data);
    });
  });
}

async function startServer() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required; configure it in the environment or .env file");
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  await initializeDatabase(pool);
  const server = createServer(pool);
  server.listen(port, "0.0.0.0", () => {
    console.log(`FerroDB Pulse running at http://localhost:${port}`);
    console.log(`PostgreSQL storage initialized for application version ${appVersion}`);
  });
  server.on("close", () => pool.end());
}

if (require.main === module) {
  startServer().catch(error => {
    console.error("FerroDB Pulse could not start:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { createServer, initializeDatabase, isApplicationState };
