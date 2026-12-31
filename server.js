require("dotenv").config();

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { Pool } = require("pg");
const { createClient } = require("redis");
const topologySeed = require("./topology-seed.json");
const { MissingCredentialsError, collectTargetMetrics } = require("./target-collector");

const root = __dirname;
const port = Number(process.env.PORT || 8080);
const appVersion = require("./package.json").version;
const topologyCachePrefix = "mon:v1:topo:graph:";
let previousCpuTimes = null;
let lastMetricsPruneAt = 0;
let lastMetricSampleAt = 0;
let lastMetricSample = null;
let metricSampleInFlight = null;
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
    ["databases", "users", "alerts", "alertRules", "maintenanceWindows"].every(collection =>
      Array.isArray(value[collection]) &&
      value[collection].every(record => record && Number.isSafeInteger(record.id) && record.id > 0) &&
      new Set(value[collection].map(record => record.id)).size === value[collection].length
    ) &&
    Array.isArray(value.auditLogs) &&
    value.settings &&
    typeof value.settings === "object" &&
    !Array.isArray(value.settings);
}

const applicationCollections = {
  databases:{
    table:"master.monitored_databases",
    fields:[
      ["id","id","number"], ["name","name"], ["dbName","db_name"], ["host","host"],
      ["port","port","number"], ["type","db_type"], ["connections","connections","number"],
      ["tps","tps"], ["status","status"], ["isSaas","is_saas","boolean"],
      ["isActive","is_active","boolean"], ["config","connection_config","json"]
    ]
  },
  users:{
    table:"master.users",
    fields:[
      ["id","id","number"], ["name","full_name"], ["username","username"],
      ["email","email"], ["password","password"], ["role","role"],
      ["status","status"], ["lastLogin","last_login"]
    ]
  },
  alerts:{
    table:"master.alerts",
    fields:[
      ["id","id","number"], ["ruleId","rule_id"], ["severity","severity"],
      ["database","database_name"], ["databaseId","database_id","number"],
      ["title","title"], ["message","message"], ["time","occurred_at"],
      ["metric","metric"], ["value","value","json"], ["state","state"],
      ["silenceUntil","silence_until"], ["ackBy","ack_by"], ["ackAt","ack_at"]
    ]
  },
  alertRules:{
    table:"master.alert_rules",
    fields:[
      ["id","id","number"], ["name","name"], ["metric","metric"], ["operator","operator"],
      ["threshold","threshold","json"], ["recovery","recovery","json"], ["severity","severity"],
      ["duration","duration_seconds","number"], ["cooldown","cooldown_seconds","number"],
      ["enabled","enabled","boolean"], ["channels","channels","array"]
    ]
  },
  maintenanceWindows:{
    table:"master.maintenance_windows",
    fields:[
      ["id","id","number"], ["databaseId","database_id","number"], ["reason","reason"],
      ["startsAt","starts_at"], ["endsAt","ends_at"]
    ]
  }
};
const auditLogDescriptor = {
  table:"master.audit_logs",
  fields:[
    ["at","created_at_text"], ["actor","actor"], ["action","action"],
    ["target","target"], ["detail","detail"], ["level","level"]
  ]
};

function recordExtraFields(record, fields) {
  const knownFields = new Set(fields.map(([key]) => key));
  return Object.fromEntries(Object.entries(record).filter(([key]) => !knownFields.has(key)));
}

function recordFromRow(row, fields) {
  const record = { ...row.extra_json };
  const presentFields = new Set(row.present_fields);
  for (const [key, column, kind] of fields) {
    if (!presentFields.has(key)) continue;
    const value = row[column];
    record[key] = kind === "number" && value !== null ? Number(value) : value;
  }
  return record;
}

async function insertApplicationRecord(client, descriptor, record, sortOrder, upsert = false) {
  const columns = ["sort_order", "present_fields", "extra_json"];
  const values = [sortOrder, Object.keys(record), JSON.stringify(recordExtraFields(record, descriptor.fields))];
  const placeholders = ["$1", "$2", "$3::jsonb"];
  for (const [key, column, kind] of descriptor.fields) {
    columns.push(column);
    const index = values.length + 1;
    const value = Object.prototype.hasOwnProperty.call(record, key) ? record[key] : null;
    values.push(kind === "json" && value !== null ? JSON.stringify(value) : value);
    placeholders.push(kind === "json" ? `$${index}::jsonb` : `$${index}`);
  }
  const conflictClause = upsert
    ? ` ON CONFLICT (id) DO UPDATE SET ${columns.filter(column => column !== "id").map(column => `${column} = EXCLUDED.${column}`).join(", ")}`
    : "";
  try {
    await client.query(
      `INSERT INTO ${descriptor.table} (${columns.join(", ")})
       VALUES (${placeholders.join(", ")})${conflictClause}`,
      values
    );
  } catch (error) {
    throw new Error(`Could not save a record to ${descriptor.table}: ${error.message}`);
  }
}

async function readApplicationState(pool) {
  const collectionEntries = Object.entries(applicationCollections);
  const collectionResults = await Promise.all(collectionEntries.map(([, descriptor]) =>
    pool.query(
      `SELECT sort_order, present_fields, extra_json, ${descriptor.fields.map(([, column]) => column).join(", ")}
       FROM ${descriptor.table}
       ORDER BY sort_order, id`
    )
  ));
  const auditResult = await pool.query(
    `SELECT sort_order, present_fields, extra_json,
            ${auditLogDescriptor.fields.map(([, column]) => column).join(", ")}
     FROM ${auditLogDescriptor.table}
     ORDER BY sort_order, id`
  );
  const settingsResult = await pool.query(
    "SELECT setting_key, setting_json FROM master.app_settings ORDER BY setting_key"
  );
  const initializedResult = await pool.query(
    "SELECT id FROM master.app_data_state WHERE id = 1"
  );
  const hasData = collectionResults.some(result => result.rows.length > 0) ||
    auditResult.rows.length > 0 || settingsResult.rows.length > 0 || initializedResult.rows.length > 0;
  if (!hasData) return null;

  const state = {};
  collectionEntries.forEach(([key], index) => {
    state[key] = collectionResults[index].rows.map(row => recordFromRow(row, applicationCollections[key].fields));
  });
  state.auditLogs = auditResult.rows.map(row => recordFromRow(row, auditLogDescriptor.fields));
  state.settings = Object.fromEntries(settingsResult.rows.map(row => [row.setting_key, row.setting_json]));
  return state;
}

async function replaceApplicationState(client, state) {
  const databaseIds = state.databases.map(database => database.id);
  await client.query(
    "DELETE FROM master.monitored_databases WHERE NOT (id = ANY($1::bigint[]))",
    [databaseIds]
  );
  for (const [collection, descriptor] of Object.entries(applicationCollections)) {
    if (collection !== "databases") await client.query(`DELETE FROM ${descriptor.table}`);
  }
  await client.query(`DELETE FROM ${auditLogDescriptor.table}`);
  await client.query("DELETE FROM master.app_settings");

  for (const [collection, descriptor] of Object.entries(applicationCollections)) {
    for (const [sortOrder, record] of state[collection].entries()) {
      await insertApplicationRecord(client, descriptor, record, sortOrder, collection === "databases");
    }
  }
  for (const [sortOrder, record] of state.auditLogs.entries()) {
    await insertApplicationRecord(client, auditLogDescriptor, record, sortOrder);
  }
  for (const [key, value] of Object.entries(state.settings)) {
    await client.query(
      `INSERT INTO master.app_settings (setting_key, setting_json)
       VALUES ($1, $2::jsonb)`,
      [key, JSON.stringify(value)]
    );
  }
  await client.query(
    `INSERT INTO master.app_data_state (id, updated_at)
     VALUES (1, NOW())
     ON CONFLICT (id) DO UPDATE SET updated_at = NOW()`
  );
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

function readHostCpuPercent() {
  const current = os.cpus().map(cpu => cpu.times);
  if (!previousCpuTimes || previousCpuTimes.length !== current.length) {
    previousCpuTimes = current;
    return 0;
  }
  let busyDelta = 0;
  let totalDelta = 0;
  current.forEach((cpu, index) => {
    const previous = previousCpuTimes[index];
    const total = cpu.user + cpu.nice + cpu.sys + cpu.idle + cpu.irq;
    const previousTotal = previous.user + previous.nice + previous.sys + previous.idle + previous.irq;
    busyDelta += (cpu.user + cpu.nice + cpu.sys + cpu.irq) -
      (previous.user + previous.nice + previous.sys + previous.irq);
    totalDelta += total - previousTotal;
  });
  previousCpuTimes = current;
  return totalDelta > 0 ? Math.max(0, Math.min(100, busyDelta / totalDelta * 100)) : 0;
}

async function capturePostgresMetrics(pool) {
  const [databaseResult, previousResult] = await Promise.all([
    pool.query(`
      SELECT
        current_database() AS database_name,
        (stats.xact_commit + stats.xact_rollback)::text AS transactions_total,
        (stats.tup_returned + stats.tup_fetched + stats.tup_inserted + stats.tup_updated + stats.tup_deleted)::text AS rows_processed_total,
        CASE WHEN stats.blks_hit + stats.blks_read = 0 THEN 0
             ELSE ROUND(stats.blks_hit::numeric * 100 / (stats.blks_hit + stats.blks_read), 2) END AS cache_hit_pct,
        (SELECT COUNT(*)::integer FROM pg_stat_activity WHERE datname = current_database()) AS active_sessions,
        pg_database_size(current_database())::text AS database_size_bytes
      FROM pg_stat_database AS stats
      WHERE stats.datname = current_database()
    `),
    pool.query(`
      SELECT sampled_at, transactions_total, rows_processed_total
      FROM resource.postgres_metric_samples
      ORDER BY sampled_at DESC LIMIT 1
    `)
  ]);
  const database = databaseResult.rows[0];
  if (!database) throw new Error("PostgreSQL statistics are unavailable for the current database");

  const sampledAt = new Date();
  const previous = previousResult.rows[0];
  const elapsedSeconds = previous
    ? Math.max(0.001, (sampledAt.getTime() - new Date(previous.sampled_at).getTime()) / 1000)
    : 0;
  const counterRate = (current, earlier) => {
    if (!earlier || elapsedSeconds === 0) return 0;
    const delta = BigInt(current) - BigInt(earlier);
    return delta > 0n ? Number(delta) / elapsedSeconds : 0;
  };
  const hostMemoryTotalBytes = os.totalmem();
  const hostMemoryUsedBytes = hostMemoryTotalBytes - os.freemem();
  const values = {
    sampledAt,
    hostCpuPct:readHostCpuPercent(),
    hostMemoryPct:hostMemoryTotalBytes ? hostMemoryUsedBytes / hostMemoryTotalBytes * 100 : 0,
    hostMemoryUsedBytes,
    hostMemoryTotalBytes,
    databaseName:database.database_name,
    transactionsTotal:database.transactions_total,
    rowsProcessedTotal:database.rows_processed_total,
    transactionsPerSec:counterRate(database.transactions_total, previous?.transactions_total),
    rowsPerSec:counterRate(database.rows_processed_total, previous?.rows_processed_total),
    cacheHitPct:Number(database.cache_hit_pct),
    activeSessions:database.active_sessions,
    databaseSizeBytes:database.database_size_bytes
  };
  const result = await pool.query(
    `INSERT INTO resource.postgres_metric_samples
       (sampled_at, host_cpu_pct, host_memory_pct, host_memory_used_bytes, host_memory_total_bytes,
        database_name, transactions_total, rows_processed_total, transactions_per_sec, rows_per_sec,
        cache_hit_pct, active_sessions, database_size_bytes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     RETURNING sampled_at, host_cpu_pct, host_memory_pct, host_memory_used_bytes, host_memory_total_bytes,
       database_name, transactions_per_sec, rows_per_sec, cache_hit_pct, active_sessions, database_size_bytes`,
    [values.sampledAt, values.hostCpuPct, values.hostMemoryPct, values.hostMemoryUsedBytes,
      values.hostMemoryTotalBytes, values.databaseName, values.transactionsTotal,
      values.rowsProcessedTotal, values.transactionsPerSec, values.rowsPerSec,
      values.cacheHitPct, values.activeSessions, values.databaseSizeBytes]
  );
  if (Date.now() - lastMetricsPruneAt > 3600000) {
    await pool.query("DELETE FROM resource.postgres_metric_samples WHERE sampled_at < NOW() - INTERVAL '90 days'");
    lastMetricsPruneAt = Date.now();
  }
  return result.rows[0];
}

async function getCurrentPostgresMetric(pool) {
  if (metricSampleInFlight) return metricSampleInFlight;
  if (lastMetricSample && Date.now() - lastMetricSampleAt < 5000) return lastMetricSample;
  metricSampleInFlight = capturePostgresMetrics(pool);
  try {
    lastMetricSample = await metricSampleInFlight;
    lastMetricSampleAt = Date.now();
    return lastMetricSample;
  } finally {
    metricSampleInFlight = null;
  }
}

async function readPostgresMetricHistory(pool, rangeSeconds, rangeFrom = null, rangeTo = null) {
  const fromTo = rangeFrom && rangeTo;
  const result = await pool.query(
    `WITH windowed AS (
       SELECT sampled_at, host_cpu_pct, host_memory_pct, database_name,
              transactions_per_sec, rows_per_sec, cache_hit_pct, active_sessions, database_size_bytes,
              ROW_NUMBER() OVER (ORDER BY sampled_at) AS row_number,
              COUNT(*) OVER () AS total_rows
       FROM resource.postgres_metric_samples
       WHERE ${fromTo ? "sampled_at BETWEEN $1::timestamptz AND $2::timestamptz" : "sampled_at >= NOW() - ($1 * INTERVAL '1 second')"}
     )
     SELECT sampled_at, host_cpu_pct, host_memory_pct, database_name,
            transactions_per_sec, rows_per_sec, cache_hit_pct, active_sessions, database_size_bytes
     FROM windowed
     WHERE row_number = 1 OR row_number = total_rows
        OR MOD(row_number, GREATEST(1, CEIL(total_rows::numeric / 300)::bigint)) = 0
     ORDER BY sampled_at`,
    fromTo ? [rangeFrom, rangeTo] : [rangeSeconds]
  );
  return result.rows;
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
    CREATE TABLE IF NOT EXISTS resource.postgres_metric_samples (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      sampled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      host_cpu_pct DOUBLE PRECISION NOT NULL,
      host_memory_pct DOUBLE PRECISION NOT NULL,
      host_memory_used_bytes BIGINT NOT NULL,
      host_memory_total_bytes BIGINT NOT NULL,
      database_name TEXT NOT NULL,
      transactions_total BIGINT NOT NULL,
      rows_processed_total BIGINT NOT NULL,
      transactions_per_sec DOUBLE PRECISION NOT NULL,
      rows_per_sec DOUBLE PRECISION NOT NULL,
      cache_hit_pct DOUBLE PRECISION NOT NULL,
      active_sessions INTEGER NOT NULL,
      database_size_bytes BIGINT NOT NULL
    )
  `);
  await pool.query("CREATE INDEX IF NOT EXISTS idx_postgres_metric_samples_time ON resource.postgres_metric_samples(sampled_at DESC)");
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

async function initializeApplicationDataTables(pool) {
  const recordColumns = `
    sort_order INTEGER NOT NULL DEFAULT 0,
    present_fields TEXT[] NOT NULL DEFAULT '{}',
    extra_json JSONB NOT NULL DEFAULT '{}'::jsonb
  `;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS master.monitored_databases (
      id BIGINT PRIMARY KEY, ${recordColumns},
      name TEXT, db_name TEXT, host TEXT, port INTEGER, db_type TEXT,
      connections INTEGER, tps TEXT, status TEXT, is_saas BOOLEAN, is_active BOOLEAN,
      connection_config JSONB
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS master.database_credentials (
      database_id BIGINT PRIMARY KEY REFERENCES master.monitored_databases(id) ON DELETE CASCADE,
      username TEXT,
      password_ciphertext TEXT NOT NULL,
      password_nonce TEXT NOT NULL,
      password_tag TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS resource.database_monitoring_status (
      database_id BIGINT PRIMARY KEY REFERENCES master.monitored_databases(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('UP','DOWN','DEGRADED','PAUSED')),
      connections INTEGER,
      tps DOUBLE PRECISION,
      total_counter NUMERIC(30,0),
      checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_error TEXT
    )
  `);
  await pool.query("CREATE INDEX IF NOT EXISTS idx_database_monitoring_status_checked_at ON resource.database_monitoring_status(checked_at DESC)");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS master.users (
      id BIGINT PRIMARY KEY, ${recordColumns},
      full_name TEXT, username TEXT, email TEXT, password TEXT, role TEXT,
      status TEXT, last_login TEXT
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS master.alerts (
      id BIGINT PRIMARY KEY, ${recordColumns},
      rule_id TEXT, severity TEXT, database_name TEXT, database_id BIGINT, title TEXT,
      message TEXT, occurred_at TEXT, metric TEXT, value JSONB, state TEXT,
      silence_until TEXT, ack_by TEXT, ack_at TEXT
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS master.alert_rules (
      id BIGINT PRIMARY KEY, ${recordColumns},
      name TEXT, metric TEXT, operator TEXT, threshold JSONB, recovery JSONB,
      severity TEXT, duration_seconds INTEGER, cooldown_seconds INTEGER,
      enabled BOOLEAN, channels TEXT[]
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS master.maintenance_windows (
      id BIGINT PRIMARY KEY, ${recordColumns},
      database_id BIGINT, reason TEXT, starts_at TEXT, ends_at TEXT
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS master.audit_logs (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, ${recordColumns},
      created_at_text TEXT, actor TEXT, action TEXT, target TEXT, detail TEXT, level TEXT
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS master.app_settings (
      setting_key TEXT PRIMARY KEY,
      setting_json JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS master.app_data_state (
      id SMALLINT PRIMARY KEY CHECK (id = 1),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.app_migrations (
      migration_key TEXT PRIMARY KEY,
      completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

function credentialEncryptionKey() {
  const configuredKey = process.env.CREDENTIAL_ENCRYPTION_KEY || "";
  if (!/^[0-9a-fA-F]{64}$/.test(configuredKey)) {
    throw new HttpError(503, "Credential encryption is unavailable; configure a 32-byte hex CREDENTIAL_ENCRYPTION_KEY");
  }
  return Buffer.from(configuredKey, "hex");
}

function encryptDatabasePassword(password) {
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", credentialEncryptionKey(), nonce);
  const ciphertext = Buffer.concat([cipher.update(password, "utf8"), cipher.final()]);
  return {
    ciphertext:ciphertext.toString("base64"),
    nonce:nonce.toString("base64"),
    tag:cipher.getAuthTag().toString("base64")
  };
}

function decryptDatabaseCredential(row) {
  if (!row) return null;
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    credentialEncryptionKey(),
    Buffer.from(row.password_nonce, "base64")
  );
  decipher.setAuthTag(Buffer.from(row.password_tag, "base64"));
  const password = Buffer.concat([
    decipher.update(Buffer.from(row.password_ciphertext, "base64")),
    decipher.final()
  ]).toString("utf8");
  return { username:row.username, password };
}

async function readDatabaseCredential(pool, databaseId) {
  const result = await pool.query(
    `SELECT username, password_ciphertext, password_nonce, password_tag
     FROM master.database_credentials
     WHERE database_id = $1`,
    [databaseId]
  );
  return decryptDatabaseCredential(result.rows[0]);
}

function sanitizeTargetError(error, credentials) {
  let message = error?.message || "The target database could not be queried";
  if (credentials?.password) message = message.split(credentials.password).join("[redacted]");
  return message.slice(0, 500);
}

function targetFromRow(row) {
  return {
    id:Number(row.id),
    name:row.name,
    dbName:row.db_name,
    host:row.host,
    port:Number(row.port),
    type:row.db_type,
    isSaas:row.is_saas === true,
    isActive:row.is_active !== false,
    config:row.connection_config || {}
  };
}

function validateTargetInput(value) {
  const supportedEngines = new Set(["POSTGRES", "SQLSERVER", "REDIS", "MONGODB", "ORACLE", "MYSQL", "MARIADB"]);
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      typeof value.name !== "string" || !value.name.trim() ||
      typeof value.host !== "string" || !value.host.trim() ||
      !supportedEngines.has(value.type) ||
      !Number.isInteger(Number(value.port)) || Number(value.port) < 1 || Number(value.port) > 65535 ||
      typeof value.dbName !== "string" || !value.dbName.trim() ||
      (value.config !== undefined && (!value.config || typeof value.config !== "object" || Array.isArray(value.config)))) {
    throw new HttpError(400, "A database name, supported engine, host, valid port, and database name are required");
  }
  if (value.id !== undefined && (!Number.isSafeInteger(Number(value.id)) || Number(value.id) < 1)) {
    throw new HttpError(400, "Database id is invalid");
  }
  return {
    id:value.id === undefined ? null : Number(value.id),
    name:value.name.trim(),
    dbName:value.dbName.trim(),
    host:value.host.trim(),
    port:Number(value.port),
    type:value.type,
    isSaas:value.isSaas === true,
    config:value.config || {}
  };
}

function calculateTransactionsPerSecond(currentCounter, previousCounter, previousCheckedAt, checkedAt) {
  if (currentCounter === null || currentCounter === undefined) return null;
  if (previousCounter === null || previousCounter === undefined || !previousCheckedAt) return 0;
  const elapsedSeconds = (checkedAt.getTime() - new Date(previousCheckedAt).getTime()) / 1000;
  if (elapsedSeconds <= 0) return 0;
  const delta = BigInt(currentCounter) - BigInt(previousCounter);
  return delta < 0n ? 0 : Number(delta) / elapsedSeconds;
}

async function saveMonitoringStatus(pool, database, status, sample, lastError = null) {
  const checkedAt = new Date();
  const previousResult = await pool.query(
    `SELECT total_counter, checked_at
     FROM resource.database_monitoring_status
     WHERE database_id = $1`,
    [database.id]
  );
  const previous = previousResult.rows[0];
  const transactionsPerSecond = sample?.tps === undefined
    ? calculateTransactionsPerSecond(sample?.counter, previous?.total_counter, previous?.checked_at, checkedAt)
    : Number(sample.tps);
  await pool.query(
    `INSERT INTO resource.database_monitoring_status
       (database_id, status, connections, tps, total_counter, checked_at, last_error)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (database_id) DO UPDATE SET
       status = EXCLUDED.status,
       connections = EXCLUDED.connections,
       tps = EXCLUDED.tps,
       total_counter = EXCLUDED.total_counter,
       checked_at = EXCLUDED.checked_at,
       last_error = EXCLUDED.last_error`,
    [database.id, status, sample?.connections ?? null, transactionsPerSecond,
      sample?.counter ?? null, checkedAt, lastError]
  );
}

async function collectDatabaseTargets(pool) {
  const targetsResult = await pool.query(`
    SELECT id, name, db_name, host, port, db_type, is_saas, is_active, connection_config
    FROM master.monitored_databases
    ORDER BY sort_order, id
  `);
  await Promise.all(targetsResult.rows.map(async row => {
    const database = targetFromRow(row);
    if (!database.isActive) {
      await saveMonitoringStatus(pool, database, "PAUSED", null);
      return;
    }

    let credentials = null;
    try {
      credentials = await readDatabaseCredential(pool, database.id);
      const sample = await collectTargetMetrics(database, credentials, {
        sharedPool:pool,
        applicationDatabaseUrl:process.env.DATABASE_URL,
        timeoutMs:Number(process.env.TARGET_CONNECT_TIMEOUT_MS || 5000)
      });
      await saveMonitoringStatus(pool, database, sample.metricError ? "DEGRADED" : "UP", sample, sample.metricError || null);
    } catch (error) {
      const status = error instanceof MissingCredentialsError ? "DEGRADED" : "DOWN";
      await saveMonitoringStatus(pool, database, status, null, sanitizeTargetError(error, credentials));
    }
  }));
}

function startDatabaseCollector(pool) {
  const intervalSeconds = Number(process.env.POLL_INTERVAL_SECONDS || 10);
  const intervalMs = Math.max(5000, Number.isFinite(intervalSeconds) ? intervalSeconds * 1000 : 10000);
  let inFlight = false;
  const collect = async () => {
    if (inFlight) return;
    inFlight = true;
    try {
      await collectDatabaseTargets(pool);
    } catch (error) {
      console.error("Live database collection failed:", error.message);
    } finally {
      inFlight = false;
    }
  };
  void collect();
  const timer = setInterval(collect, intervalMs);
  return () => clearInterval(timer);
}

async function readPreviousApplicationState(client) {
  const oldMigration = await client.query(
    "SELECT 1 FROM public.app_migrations WHERE migration_key = $1",
    ["normalize_app_state_v1"]
  );
  if (oldMigration.rows.length > 0) {
    const oldTables = {
      databases:"app_databases",
      users:"app_users",
      alerts:"app_alerts",
      alertRules:"app_alert_rules",
      maintenanceWindows:"app_maintenance_windows"
    };
    const state = {};
    for (const [collection, table] of Object.entries(oldTables)) {
      const result = await client.query(
        `SELECT record_json FROM public.${table} ORDER BY sort_order, id`
      );
      state[collection] = result.rows.map(row => row.record_json);
    }
    const auditResult = await client.query("SELECT record_json FROM public.app_audit_logs ORDER BY id");
    const settingsResult = await client.query("SELECT setting_key, setting_json FROM public.app_settings ORDER BY setting_key");
    const stateMarker = await client.query("SELECT id FROM public.app_data_state WHERE id = 1");
    state.auditLogs = auditResult.rows.map(row => row.record_json);
    state.settings = Object.fromEntries(settingsResult.rows.map(row => [row.setting_key, row.setting_json]));
    if (stateMarker.rows.length > 0 || Object.values(state).some(value => value.length > 0)) return state;
  }
  const legacy = await client.query("SELECT state FROM public.app_state WHERE id = 1");
  return legacy.rows[0]?.state ?? null;
}

async function migrateLegacyApplicationState(pool) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const migration = await client.query(
      "SELECT 1 FROM public.app_migrations WHERE migration_key = $1",
      ["normalize_app_state_relational_v2"]
    );
    if (migration.rows.length > 0) {
      await client.query("COMMIT");
      return;
    }

    const state = await readPreviousApplicationState(client);
    if (state && !isApplicationState(state)) {
      throw new Error("Legacy application state is invalid; normalized data migration was not completed");
    }
    if (state) await replaceApplicationState(client, state);
    await client.query(`
      DROP TABLE IF EXISTS public.app_databases, public.app_users, public.app_alerts,
        public.app_alert_rules, public.app_maintenance_windows, public.app_audit_logs,
        public.app_settings, public.app_data_state
    `);
    await client.query(
      "INSERT INTO public.app_migrations (migration_key) VALUES ($1)",
      ["normalize_app_state_relational_v2"]
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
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
  await initializeApplicationDataTables(pool);
  await migrateLegacyApplicationState(pool);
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
      if (requestPath === "/api/v1/databases/live" && req.method === "GET") {
        const result = await pool.query(`
          SELECT target.id AS database_id, monitoring.status, monitoring.connections, monitoring.tps,
                 monitoring.checked_at, monitoring.last_error
          FROM master.monitored_databases AS target
          LEFT JOIN resource.database_monitoring_status AS monitoring ON monitoring.database_id = target.id
          ORDER BY target.sort_order, target.id
        `);
        sendJson(res, 200, result.rows.map(row => ({
          id:Number(row.database_id),
          status:row.status || "CHECKING",
          connections:row.connections === null ? null : Number(row.connections),
          tps:row.tps === null ? null : Number(row.tps),
          checkedAt:row.checked_at,
          error:row.last_error
        })));
        return;
      }

      if (requestPath === "/api/v1/databases/live/refresh" && req.method === "POST") {
        await collectDatabaseTargets(pool);
        const result = await pool.query(`
          SELECT target.id AS database_id, monitoring.status, monitoring.connections, monitoring.tps,
                 monitoring.checked_at, monitoring.last_error
          FROM master.monitored_databases AS target
          LEFT JOIN resource.database_monitoring_status AS monitoring ON monitoring.database_id = target.id
          ORDER BY target.sort_order, target.id
        `);
        sendJson(res, 200, result.rows.map(row => ({
          id:Number(row.database_id),
          status:row.status || "CHECKING",
          connections:row.connections === null ? null : Number(row.connections),
          tps:row.tps === null ? null : Number(row.tps),
          checkedAt:row.checked_at,
          error:row.last_error
        })));
        return;
      }

      const credentialMatch = requestPath.match(/^\/api\/v1\/databases\/(\d+)\/credentials$/);
      if (credentialMatch && (req.method === "PUT" || req.method === "DELETE")) {
        const databaseId = Number(credentialMatch[1]);
        if (!Number.isSafeInteger(databaseId) || databaseId < 1) {
          sendJson(res, 400, { error:"Database id is invalid" });
          return;
        }
        const existing = await pool.query("SELECT id FROM master.monitored_databases WHERE id = $1", [databaseId]);
        if (!existing.rows[0]) {
          sendJson(res, 404, { error:"Database target not found" });
          return;
        }
        if (req.method === "DELETE") {
          await pool.query("DELETE FROM master.database_credentials WHERE database_id = $1", [databaseId]);
          sendJson(res, 200, { saved:true });
          return;
        }
        const body = await readJsonBody(req);
        if (!body || typeof body.password !== "string" || body.password.length < 1 || body.password.length > 4096 ||
            (body.username !== undefined && (typeof body.username !== "string" || body.username.length > 255))) {
          sendJson(res, 400, { error:"A password (up to 4096 characters) and optional username (up to 255 characters) are required" });
          return;
        }
        const encrypted = encryptDatabasePassword(body.password);
        await pool.query(
          `INSERT INTO master.database_credentials
             (database_id, username, password_ciphertext, password_nonce, password_tag, updated_at)
           VALUES ($1, $2, $3, $4, $5, NOW())
           ON CONFLICT (database_id) DO UPDATE SET
             username = EXCLUDED.username,
             password_ciphertext = EXCLUDED.password_ciphertext,
             password_nonce = EXCLUDED.password_nonce,
             password_tag = EXCLUDED.password_tag,
             updated_at = NOW()`,
          [databaseId, body.username?.trim() || null, encrypted.ciphertext, encrypted.nonce, encrypted.tag]
        );
        sendJson(res, 200, { saved:true });
        return;
      }

      if (requestPath === "/api/v1/databases/test-connection" && req.method === "POST") {
        const body = await readJsonBody(req);
        let database;
        try {
          database = validateTargetInput(body?.database);
        } catch (error) {
          sendJson(res, error.statusCode || 400, { error:error.message });
          return;
        }
        let credentials = null;
        if (body.credentials !== undefined) {
          if (!body.credentials || typeof body.credentials !== "object" || Array.isArray(body.credentials) ||
              typeof body.credentials.password !== "string" ||
              (body.credentials.username !== undefined && typeof body.credentials.username !== "string")) {
            sendJson(res, 400, { error:"Connection credentials are invalid" });
            return;
          }
          credentials = {
            username:body.credentials.username?.trim() || null,
            password:body.credentials.password || null
          };
        } else if (database.id !== null) {
          credentials = await readDatabaseCredential(pool, database.id);
        }
        try {
          const sample = await collectTargetMetrics(database, credentials, {
            sharedPool:pool,
            applicationDatabaseUrl:process.env.DATABASE_URL,
            timeoutMs:Number(process.env.TARGET_CONNECT_TIMEOUT_MS || 5000)
          });
          sendJson(res, 200, {
            connected:true,
            connections:sample.connections,
            tps:sample.tps === undefined ? null : sample.tps
          });
        } catch (error) {
          sendJson(res, error.statusCode || 502, { error:sanitizeTargetError(error, credentials) });
        }
        return;
      }

      if (requestPath === "/api/v1/metrics/postgres" && req.method === "GET") {
        const ranges = { "1m":60, "15m":900, "1h":3600, "24h":86400, "7d":604800, "30d":2592000, "90d":7776000 };
        const range = requestUrl.searchParams.get("range") || "1h";
        const rangeFrom = requestUrl.searchParams.get("from");
        const rangeTo = requestUrl.searchParams.get("to");
        const isCustomRange = Boolean(rangeFrom || rangeTo);
        const rangeSeconds = ranges[range] || (isCustomRange ? ranges["1h"] : null);
        if (!rangeSeconds) {
          sendJson(res, 400, { error:"Unsupported metrics time range" });
          return;
        }
        if (isCustomRange) {
          const fromTime = new Date(rangeFrom);
          const toTime = new Date(rangeTo);
          if (!rangeFrom || !rangeTo || Number.isNaN(fromTime.getTime()) || Number.isNaN(toTime.getTime()) ||
              toTime <= fromTime || toTime - fromTime > 7776000000) {
            sendJson(res, 400, { error:"Custom metrics range must be valid and no longer than 90 days" });
            return;
          }
        }
        const current = await getCurrentPostgresMetric(pool);
        const metrics = await readPostgresMetricHistory(pool, rangeSeconds, isCustomRange ? rangeFrom : null, isCustomRange ? rangeTo : null);
        const serializeMetric = metric => ({
          timestamp:metric.sampled_at,
          hostCpuPct:Number(metric.host_cpu_pct),
          hostMemoryPct:Number(metric.host_memory_pct),
          databaseName:metric.database_name,
          transactionsPerSec:Number(metric.transactions_per_sec),
          rowsPerSec:Number(metric.rows_per_sec),
          cacheHitPct:Number(metric.cache_hit_pct),
          activeSessions:Number(metric.active_sessions),
          databaseSizeBytes:Number(metric.database_size_bytes)
        });
        sendJson(res, 200, {
          source:{ type:"postgresql", database:current.database_name, host:os.hostname(), sampleIntervalSeconds:10 },
          current:serializeMetric(current),
          metrics:metrics.map(serializeMetric)
        });
        return;
      }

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
        const alertResult = await pool.query(
          `SELECT sort_order, present_fields, extra_json,
                  ${applicationCollections.alerts.fields.map(([, column]) => column).join(", ")}
           FROM ${applicationCollections.alerts.table}
           ORDER BY sort_order, id`
        );
        const databaseId = node.metadata_json?.targetDatabaseId;
        const issues = alertResult.rows.map(row => recordFromRow(row, applicationCollections.alerts.fields)).filter(alert =>
          alert.databaseId === databaseId && ["Firing","Acknowledged"].includes(alert.state)
        );
        sendJson(res, 200, { issues, node });
        return;
      }

      if (requestPath === "/api/v1/state" && req.method === "GET") {
        sendJson(res, 200, await readApplicationState(pool));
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
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          await replaceApplicationState(client, state);
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        } finally {
          client.release();
        }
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
  server.on("close", () => {
    for (const clients of topologyClients.values()) {
      for (const client of clients) client.end();
    }
    if (subscriber?.isOpen) {
      subscriber.quit().catch(error => console.warn("Could not close topology subscriber:", error.message));
    }
  });
  return server;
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
  const stopCollector = startDatabaseCollector(pool);
  const server = createServer(pool, redis);
  server.on("close", stopCollector);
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
  applicationCollections,
  auditLogDescriptor,
  autoLayoutTopology,
  capturePostgresMetrics,
  calculateTransactionsPerSecond,
  createServer,
  decryptDatabaseCredential,
  encryptDatabasePassword,
  getCurrentPostgresMetric,
  initializeDatabase,
  isApplicationState,
  isTopologyLayoutUpdate,
  readPostgresMetricHistory,
  listTopologyViews,
  readTopologyView,
  saveTopologyLayout
};
