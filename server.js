require("dotenv").config();

const http = require("http");
const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");
const { createClient } = require("redis");
const topologySeed = require("./topology-seed.json");

const root = __dirname;
const port = Number(process.env.PORT || 8080);
const appVersion = require("./package.json").version;
const topologyCachePrefix = "mon:v1:topo:graph:";
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml"
};

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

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
        reject(new HttpError(413, "Request body exceeds the 2 MB limit"));
      }
    });
    req.on("end", () => {
      if (tooLarge) return;
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new HttpError(400, "Request body must contain valid JSON"));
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

function isTopologyLayoutUpdate(value) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return value &&
    typeof value === "object" &&
    typeof value.view_slug === "string" &&
    /^[a-z0-9][a-z0-9-]{0,63}$/.test(value.view_slug) &&
    Array.isArray(value.nodes) &&
    value.nodes.length > 0 &&
    value.nodes.length <= 200 &&
    value.nodes.every(node =>
      node &&
      typeof node.node_id === "string" &&
      uuid.test(node.node_id) &&
      Number.isFinite(node.pos_x) &&
      Math.abs(node.pos_x) <= 50000 &&
      Number.isFinite(node.pos_y) &&
      Math.abs(node.pos_y) <= 50000 &&
      typeof node.is_pinned === "boolean"
    ) &&
    value.nodes.every((node, index, nodes) =>
      nodes.findIndex(candidate => candidate.node_id === node.node_id) === index
    ) &&
    (!value.viewport || (
      Number.isFinite(value.viewport.x) &&
      Math.abs(value.viewport.x) <= 50000 &&
      Number.isFinite(value.viewport.y) &&
      Math.abs(value.viewport.y) <= 50000 &&
      Number.isFinite(value.viewport.zoom) &&
      value.viewport.zoom >= 0.25 &&
      value.viewport.zoom <= 2.5
    ));
}

async function readTopologyView(pool, slug) {
  const viewResult = await pool.query(
    `SELECT id, slug, name, environment, viewport_x, viewport_y, viewport_zoom
     FROM master.topology_views
     WHERE slug = $1`,
    [slug]
  );
  const row = viewResult.rows[0];
  if (!row) return null;

  const [nodeResult, edgeResult] = await Promise.all([
    pool.query(
      `SELECT id, node_key, label, node_type, engine, icon_name, pos_x, pos_y,
              is_pinned, health_status, open_issues_cnt, last_seen_at, metadata_json, updated_at
       FROM master.topology_nodes
       WHERE view_id = $1
       ORDER BY pos_x, pos_y, node_key`,
      [row.id]
    ),
    pool.query(
      `SELECT id, source_node_id, target_node_id, protocol, direction, status,
              latency_ms, rps_or_tps, rx_bps, tx_bps, error_rate_pct, pulse_enabled, updated_at
       FROM master.topology_edges
       WHERE view_id = $1
       ORDER BY id`,
      [row.id]
    )
  ]);

  return {
    id:row.id,
    slug:row.slug,
    name:row.name,
    environment:row.environment,
    viewport:{ x:row.viewport_x, y:row.viewport_y, zoom:row.viewport_zoom },
    nodes:nodeResult.rows.map(node => ({
      ...node,
      metadata_json:{
        latencyMs:0,
        throughput:0,
        throughputUnit:"req/s",
        rxBps:0,
        txBps:0,
        errorRatePct:0,
        cpuPct:0,
        memPct:0,
        ...node.metadata_json
      },
      targetDatabaseId:node.metadata_json?.targetDatabaseId ?? null
    })),
    edges:edgeResult.rows
  };
}

async function listTopologyViews(pool) {
  const result = await pool.query(
    `SELECT slug, name, environment
     FROM master.topology_views
     ORDER BY name, slug`
  );
  return result.rows;
}

async function getTopologyView(pool, redis, slug) {
  const cacheKey = `${topologyCachePrefix}${slug}`;
  if (redis?.isReady) {
    try {
      const cached = await redis.get(cacheKey);
      if (cached) return JSON.parse(cached);
    } catch (error) {
      console.warn("Topology Redis cache read failed; loading from PostgreSQL:", error.message);
    }
  }

  const view = await readTopologyView(pool, slug);
  if (view && redis?.isReady) {
    try {
      await redis.set(cacheKey, JSON.stringify(view), { EX:10 });
    } catch (error) {
      console.warn("Topology Redis cache write failed:", error.message);
    }
  }
  return view;
}

async function invalidateTopologyCache(redis, slug, view) {
  if (!redis?.isReady) return;
  try {
    await redis.del(`${topologyCachePrefix}${slug}`);
    await redis.publish(`mon:v1:topo:updates:${slug}`, JSON.stringify({
      type:"layout_updated",
      view
    }));
  } catch (error) {
    console.warn("Topology Redis cache invalidation failed:", error.message);
  }
}

function autoLayoutTopology(view) {
  const layers = ["client", "gateway", "proxy", "app", "api", "db"];
  const nodesByLayer = new Map(layers.map(layer => [layer, []]));
  for (const node of view.nodes) {
    const layer = nodesByLayer.get(node.node_type);
    if (layer) layer.push(node);
  }
  layers.forEach((layer, layerIndex) => {
    const nodes = nodesByLayer.get(layer);
    nodes.forEach((node, index) => {
      node.pos_x = 40 + layerIndex * 220;
      node.pos_y = 60 + index * 130;
      node.is_pinned = true;
    });
  });
  view.viewport = { x:0, y:0, zoom:1 };
  return view;
}

async function saveTopologyLayout(pool, slug, update, reason = "drag_save") {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const viewResult = await client.query(
      "SELECT id FROM master.topology_views WHERE slug = $1 FOR UPDATE",
      [slug]
    );
    const viewId = viewResult.rows[0]?.id;
    if (!viewId) throw new HttpError(404, "Topology view not found");

    for (const node of update.nodes) {
      const result = await client.query(
        `UPDATE master.topology_nodes
         SET pos_x = $1, pos_y = $2, is_pinned = $3, updated_at = NOW()
         WHERE id = $4::uuid AND view_id = $5`,
        [node.pos_x, node.pos_y, node.is_pinned, node.node_id, viewId]
      );
      if (result.rowCount !== 1) throw new HttpError(400, "Topology layout contains an unknown node");
    }

    if (update.viewport) {
      await client.query(
        `UPDATE master.topology_views
         SET viewport_x = $1, viewport_y = $2, viewport_zoom = $3, updated_at = NOW()
         WHERE id = $4`,
        [update.viewport.x, update.viewport.y, update.viewport.zoom, viewId]
      );
    }

    const snapshotResult = await client.query(
      `SELECT id AS node_id, pos_x, pos_y, is_pinned
       FROM master.topology_nodes WHERE view_id = $1 ORDER BY node_key`,
      [viewId]
    );
    await client.query(
      `INSERT INTO resource.topology_layout_history (view_id, snapshot_json, reason)
       VALUES ($1, $2::jsonb, $3)`,
      [viewId, JSON.stringify(snapshotResult.rows), reason]
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return readTopologyView(pool, slug);
}

async function initializeTopologyTables(pool) {
  await pool.query("CREATE SCHEMA IF NOT EXISTS master");
  await pool.query("CREATE SCHEMA IF NOT EXISTS resource");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS master.topology_views (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      environment TEXT NOT NULL DEFAULT 'prod',
      viewport_x DOUBLE PRECISION NOT NULL DEFAULT 0,
      viewport_y DOUBLE PRECISION NOT NULL DEFAULT 0,
      viewport_zoom DOUBLE PRECISION NOT NULL DEFAULT 1.0,
      updated_by UUID,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS master.topology_nodes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      view_id UUID NOT NULL REFERENCES master.topology_views(id) ON DELETE CASCADE,
      node_key TEXT NOT NULL,
      label TEXT NOT NULL,
      node_type TEXT NOT NULL CHECK (node_type IN ('client','gateway','proxy','app','api','db')),
      engine TEXT,
      target_db_id UUID,
      icon_name TEXT NOT NULL DEFAULT 'database',
      pos_x DOUBLE PRECISION NOT NULL DEFAULT 0,
      pos_y DOUBLE PRECISION NOT NULL DEFAULT 0,
      is_pinned BOOLEAN NOT NULL DEFAULT TRUE,
      health_status TEXT NOT NULL DEFAULT 'unknown' CHECK (health_status IN ('online','degraded','offline','unknown')),
      open_issues_cnt INTEGER NOT NULL DEFAULT 0,
      last_seen_at TIMESTAMPTZ,
      metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_by UUID,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (view_id, node_key)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS master.topology_edges (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      view_id UUID NOT NULL REFERENCES master.topology_views(id) ON DELETE CASCADE,
      source_node_id UUID NOT NULL REFERENCES master.topology_nodes(id) ON DELETE CASCADE,
      target_node_id UUID NOT NULL REFERENCES master.topology_nodes(id) ON DELETE CASCADE,
      protocol TEXT NOT NULL DEFAULT 'tcp',
      direction TEXT NOT NULL DEFAULT 'bidirectional' CHECK (direction IN ('outbound','inbound','bidirectional')),
      status TEXT NOT NULL DEFAULT 'online' CHECK (status IN ('online','degraded','offline')),
      latency_ms DOUBLE PRECISION,
      rps_or_tps DOUBLE PRECISION,
      rx_bps BIGINT NOT NULL DEFAULT 0,
      tx_bps BIGINT NOT NULL DEFAULT 0,
      error_rate_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
      pulse_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (view_id, source_node_id, target_node_id, protocol)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS resource.topology_layout_history (
      id BIGSERIAL,
      view_id UUID NOT NULL,
      snapshot_json JSONB NOT NULL,
      changed_by UUID,
      reason TEXT NOT NULL DEFAULT 'drag_save',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (id, created_at)
    ) PARTITION BY RANGE (created_at)
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS resource.topology_layout_history_default
      PARTITION OF resource.topology_layout_history DEFAULT
  `);
  await pool.query("CREATE INDEX IF NOT EXISTS idx_topo_nodes_view ON master.topology_nodes(view_id)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_topo_edges_view ON master.topology_edges(view_id)");
}

async function migrateLegacyTopology(pool) {
  const result = await pool.query(
    "SELECT state->'topology'->'views' AS views FROM public.app_state WHERE id = 1"
  );
  const views = result.rows[0]?.views;
  if (!views || typeof views !== "object") return;

  for (const [slug, view] of Object.entries(views)) {
    if (!Array.isArray(view.nodes) || !Array.isArray(view.edges)) continue;
    const inserted = await pool.query(
      `INSERT INTO master.topology_views (slug, name, environment, viewport_x, viewport_y, viewport_zoom)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (slug) DO NOTHING
       RETURNING id`,
      [slug, view.name || slug, view.environment || "prod", view.viewport?.x || 0, view.viewport?.y || 0, view.viewport?.zoom || 1]
    );
    if (!inserted.rows[0]) continue;
    const viewId = inserted.rows[0].id;
    const nodeIds = new Map();

    for (const node of view.nodes) {
      if (!node.id || !node.node_key || !node.label) continue;
      const values = [
        viewId, node.node_key, node.label, node.node_type, node.engine || null,
        node.icon_name || node.node_type, node.pos_x || 0, node.pos_y || 0,
        node.is_pinned !== false, node.health_status || "unknown", node.open_issues_cnt || 0,
        JSON.stringify({
          ...(node.metadata_json || {}),
          ...(node.targetDatabaseId ? { targetDatabaseId:node.targetDatabaseId } : {})
        })
      ];
      const nodeId = /^[0-9a-f-]{36}$/i.test(node.id) ? node.id : null;
      const query = nodeId
        ? `INSERT INTO master.topology_nodes
             (id, view_id, node_key, label, node_type, engine, icon_name, pos_x, pos_y,
              is_pinned, health_status, open_issues_cnt, metadata_json)
           VALUES ($13::uuid, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)
           ON CONFLICT (view_id, node_key) DO NOTHING
           RETURNING id`
        : `INSERT INTO master.topology_nodes
             (view_id, node_key, label, node_type, engine, icon_name, pos_x, pos_y,
              is_pinned, health_status, open_issues_cnt, metadata_json)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)
           ON CONFLICT (view_id, node_key) DO NOTHING
           RETURNING id`;
      if (nodeId) values.push(nodeId);
      const savedNode = await pool.query(query, values);
      if (savedNode.rows[0]) nodeIds.set(node.id, savedNode.rows[0].id);
    }

    const existingNodes = await pool.query(
      "SELECT id, node_key FROM master.topology_nodes WHERE view_id = $1",
      [viewId]
    );
    const idsByKey = new Map(existingNodes.rows.map(node => [node.node_key, node.id]));
    for (const edge of view.edges) {
      const sourceId = nodeIds.get(edge.source_node_id) || idsByKey.get(edge.source_node_key);
      const targetId = nodeIds.get(edge.target_node_id) || idsByKey.get(edge.target_node_key);
      if (!sourceId || !targetId) continue;
      await pool.query(
        `INSERT INTO master.topology_edges
           (view_id, source_node_id, target_node_id, protocol, direction, status, latency_ms,
            rps_or_tps, rx_bps, tx_bps, error_rate_pct, pulse_enabled)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (view_id, source_node_id, target_node_id, protocol) DO NOTHING`,
        [viewId, sourceId, targetId, edge.protocol || "tcp", edge.direction || "bidirectional",
          edge.status || "online", edge.latency_ms, edge.rps_or_tps, edge.rx_bps || 0,
          edge.tx_bps || 0, edge.error_rate_pct || 0, edge.pulse_enabled !== false]
      );
    }
  }
}

async function seedTopology(pool) {
  await pool.query(
    `INSERT INTO master.topology_views (slug, name, environment, viewport_x, viewport_y, viewport_zoom)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (slug) DO NOTHING`,
    [topologySeed.slug, topologySeed.name, topologySeed.environment,
      topologySeed.viewport.x, topologySeed.viewport.y, topologySeed.viewport.zoom]
  );
  const viewResult = await pool.query(
    "SELECT id FROM master.topology_views WHERE slug = $1",
    [topologySeed.slug]
  );
  const viewId = viewResult.rows[0].id;
  const nodesByKey = new Map();

  for (const node of topologySeed.nodes) {
    const saved = await pool.query(
      `INSERT INTO master.topology_nodes
         (id, view_id, node_key, label, node_type, engine, icon_name, pos_x, pos_y,
          is_pinned, health_status, open_issues_cnt, metadata_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, $10, $11, $12::jsonb)
       ON CONFLICT (view_id, node_key) DO NOTHING
       RETURNING id`,
      [node.id, viewId, node.node_key, node.label, node.node_type, node.engine || null,
        node.icon_name || node.node_type, node.pos_x, node.pos_y, node.health_status || "online",
        node.open_issues_cnt || 0, JSON.stringify(node.metadata_json || {})]
    );
    const id = saved.rows[0]?.id || (await pool.query(
      "SELECT id FROM master.topology_nodes WHERE view_id = $1 AND node_key = $2",
      [viewId, node.node_key]
    )).rows[0].id;
    nodesByKey.set(node.node_key, id);
  }

  for (const edge of topologySeed.edges) {
    await pool.query(
      `INSERT INTO master.topology_edges
         (id, view_id, source_node_id, target_node_id, protocol, direction, status,
          latency_ms, rps_or_tps, rx_bps, tx_bps, error_rate_pct, pulse_enabled)
       VALUES ($1, $2, $3, $4, $5, 'bidirectional', $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (view_id, source_node_id, target_node_id, protocol) DO NOTHING`,
      [edge.id, viewId, nodesByKey.get(edge.source), nodesByKey.get(edge.target),
        edge.protocol || "http", edge.status || "online", edge.latency_ms || 0,
        edge.rps_or_tps || 0, edge.rx_bps || 0, edge.tx_bps || 0,
        edge.error_rate_pct || 0, edge.pulse_enabled !== false]
    );
  }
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
  await initializeTopologyTables(pool);
  await migrateLegacyTopology(pool);
  await seedTopology(pool);
}

function createServer(pool, redis = null) {
  const topologyClients = new Map();
  let subscriber = null;
  const broadcast = (slug, payload) => {
    const clients = topologyClients.get(slug);
    if (!clients) return;
    const message = `event: topology\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of clients) {
      if (!client.destroyed) client.write(message);
    }
  };
  if (redis) {
    subscriber = redis.duplicate();
    subscriber.on("error", error => console.warn("Topology Redis subscriber error:", error.message));
    subscriber.connect()
      .then(() => subscriber.pSubscribe("mon:v1:topo:updates:*", (message, channel) => {
        const slug = channel.slice("mon:v1:topo:updates:".length);
        try {
          broadcast(slug, JSON.parse(message));
        } catch (error) {
          console.warn("Invalid topology Redis update message:", error.message);
        }
      }))
      .catch(error => console.warn("Topology Redis pub/sub unavailable:", error.message));
  }

  const server = http.createServer(async (req, res) => {
    const requestUrl = new URL(req.url, "http://localhost");
    const requestPath = requestUrl.pathname;

    try {
      const eventsMatch = requestPath.match(/^\/api\/v1\/topology\/views\/([a-z0-9-]+)\/events$/);
      if (eventsMatch && req.method === "GET") {
        const view = await readTopologyView(pool, eventsMatch[1]);
        if (!view) {
          sendJson(res, 404, { error:"Topology view not found" });
          return;
        }
        res.writeHead(200, {
          "Content-Type":"text/event-stream; charset=utf-8",
          "Cache-Control":"no-cache, no-transform",
          "Connection":"keep-alive"
        });
        res.write("retry: 10000\n\n");
        const clients = topologyClients.get(eventsMatch[1]) || new Set();
        clients.add(res);
        topologyClients.set(eventsMatch[1], clients);
        const heartbeat = setInterval(() => {
          if (!res.destroyed) res.write(": keepalive\n\n");
        }, 25000);
        req.on("close", () => {
          clearInterval(heartbeat);
          clients.delete(res);
          if (clients.size === 0) topologyClients.delete(eventsMatch[1]);
        });
        return;
      }

      if (requestPath === "/api/v1/topology/views" && req.method === "GET") {
        sendJson(res, 200, { views:await listTopologyViews(pool) });
        return;
      }

      const topologyViewMatch = requestPath.match(/^\/api\/v1\/topology\/views\/([a-z0-9-]+)$/);
      if (topologyViewMatch && req.method === "GET") {
        const view = await getTopologyView(pool, redis, topologyViewMatch[1]);
        if (!view) {
          sendJson(res, 404, { error:"Topology view not found" });
          return;
        }
        sendJson(res, 200, { view });
        return;
      }

      if (requestPath === "/api/v1/topology/nodes/positions" && req.method === "PATCH") {
        if (!req.headers["content-type"]?.includes("application/json")) {
          sendJson(res, 415, { error:"Content-Type must be application/json" });
          return;
        }
        const update = await readJsonBody(req);
        if (!isTopologyLayoutUpdate(update)) {
          sendJson(res, 400, { error:"Topology layout update is invalid" });
          return;
        }
        const view = await saveTopologyLayout(pool, update.view_slug, update);
        await invalidateTopologyCache(redis, update.view_slug, view);
        broadcast(update.view_slug, { type:"layout_updated", view });
        sendJson(res, 200, { view });
        return;
      }

      const autoLayoutMatch = requestPath.match(/^\/api\/v1\/topology\/views\/([a-z0-9-]+)\/auto-layout$/);
      if (autoLayoutMatch && req.method === "POST") {
        const currentView = await readTopologyView(pool, autoLayoutMatch[1]);
        if (!currentView) {
          sendJson(res, 404, { error:"Topology view not found" });
          return;
        }
        const view = autoLayoutTopology(currentView);
        const update = {
          viewport:view.viewport,
          nodes:view.nodes.map(node => ({
            node_id:node.id,
            pos_x:node.pos_x,
            pos_y:node.pos_y,
            is_pinned:node.is_pinned
          }))
        };
        const savedView = await saveTopologyLayout(pool, autoLayoutMatch[1], update, "auto_layout");
        await invalidateTopologyCache(redis, autoLayoutMatch[1], savedView);
        broadcast(autoLayoutMatch[1], { type:"layout_updated", view:savedView });
        sendJson(res, 200, { view:savedView });
        return;
      }

      const nodeIssuesMatch = requestPath.match(/^\/api\/v1\/topology\/nodes\/([0-9a-f-]{36})\/issues$/i);
      if (nodeIssuesMatch && req.method === "GET") {
        const nodeResult = await pool.query(
          "SELECT * FROM master.topology_nodes WHERE id = $1::uuid",
          [nodeIssuesMatch[1]]
        );
        const node = nodeResult.rows[0];
        if (!node) {
          sendJson(res, 404, { error:"Topology node not found" });
          return;
        }
        const stateResult = await pool.query("SELECT state FROM public.app_state WHERE id = 1");
        const databaseId = node.metadata_json?.targetDatabaseId;
        const issues = (stateResult.rows[0]?.state?.alerts || []).filter(alert =>
          alert.databaseId === databaseId && ["Firing","Acknowledged"].includes(alert.state)
        );
        sendJson(res, 200, { issues, node });
        return;
      }

      if (requestPath === "/api/v1/state" && req.method === "GET") {
        const result = await pool.query("SELECT state FROM public.app_state WHERE id = 1");
        sendJson(res, 200, result.rows[0]?.state ?? null);
        return;
      }

      if (requestPath === "/api/v1/state" && req.method === "PUT") {
        if (!req.headers["content-type"]?.includes("application/json")) {
          sendJson(res, 415, { error:"Content-Type must be application/json" });
          return;
        }
        const state = await readJsonBody(req);
        if (!isApplicationState(state)) {
          sendJson(res, 400, { error:"Application state is missing required collections" });
          return;
        }
        await pool.query(
          `INSERT INTO public.app_state (id, state, updated_at)
           VALUES (1, $1::jsonb, NOW())
           ON CONFLICT (id) DO UPDATE SET state = EXCLUDED.state, updated_at = NOW()`,
          [JSON.stringify(state)]
        );
        sendJson(res, 200, { saved:true });
        return;
      }

      if (requestPath === "/api/v1/version" && req.method === "GET") {
        const result = await pool.query(
          "SELECT version FROM public.app_versions WHERE version = $1",
          [appVersion]
        );
        if (!result.rows[0]) {
          sendJson(res, 503, { error:"No application version is registered" });
          return;
        }
        sendJson(res, 200, { version:result.rows[0].version });
        return;
      }

      if (requestPath.startsWith("/api/")) {
        sendJson(res, 404, { error:"API endpoint not found" });
        return;
      }
    } catch (error) {
      console.error(`Request failed for ${req.method} ${requestPath}:`, error.message);
      if (!res.headersSent) {
        const statusCode = error.statusCode || 500;
        sendJson(res, statusCode, {
          error:statusCode < 500 ? error.message : "Request could not be completed"
        });
        server.on("close", () => {
          for (const clients of topologyClients.values()) {
            for (const client of clients) client.end();
          }
          if (subscriber?.isOpen) subscriber.quit().catch(error => console.warn("Could not close topology subscriber:", error.message));
        });
        return server;
      }
      return;
    }

    const appRoute = /^\/(databases\/\d+\/metrics|topology\/[a-z0-9-]+)$/.test(requestPath);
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
      res.writeHead(200, { "Content-Type":types[path.extname(filePath)] || "application/octet-stream" });
      res.end(data);
    });
  });
}

async function connectRedis() {
  if (!process.env.REDIS_URL) return null;
  const client = createClient({
    url:process.env.REDIS_URL,
    socket:{ connectTimeout:1500, reconnectStrategy:false }
  });
  client.on("error", error => console.warn("Redis cache connection error:", error.message));
  try {
    await client.connect();
    console.log("Redis topology cache connected");
    return client;
  } catch (error) {
    console.warn("Redis cache unavailable; topology will read directly from PostgreSQL:", error.message);
    if (client.isOpen) await client.disconnect();
    else client.destroy();
    return null;
  }
}

async function startServer() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required; configure it in the environment or .env file");
  }

  const pool = new Pool({ connectionString:process.env.DATABASE_URL });
  try {
    await initializeDatabase(pool);
  } catch (error) {
    await pool.end();
    throw error;
  }
  const redis = await connectRedis();
  const server = createServer(pool, redis);
  server.listen(port, "0.0.0.0", () => {
    console.log(`FerroDB Pulse running at http://localhost:${port}`);
    console.log(`PostgreSQL storage initialized for application version ${appVersion}`);
  });
  server.on("close", () => {
    pool.end();
    if (redis?.isOpen) redis.quit().catch(error => console.warn("Could not close Redis client:", error.message));
  });
}

if (require.main === module) {
  startServer().catch(error => {
    console.error("FerroDB Pulse could not start:", error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  autoLayoutTopology,
  createServer,
  initializeDatabase,
  isApplicationState,
  isTopologyLayoutUpdate,
  listTopologyViews,
  readTopologyView,
  saveTopologyLayout
};
