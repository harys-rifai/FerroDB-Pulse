const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const {
  applicationCollections,
  auditLogDescriptor,
  calculateTransactionsPerSecond,
  createServer,
  decryptDatabaseCredential,
  encryptDatabasePassword,
  isApplicationState,
  isTopologyLayoutUpdate
} = require("../server");
const { parseRedisInfo } = require("../target-collector");

const testState = {
  databases: [{ id:7, name:"inventory-db", type:"MYSQL" }],
  users: [{ id:6, name:"Harys", username:"harys", email:"harys@example.test", password:"test-password", role:"ADMIN", status:"Active" }],
  alerts: [],
  alertRules: [],
  maintenanceWindows: [],
  auditLogs: [{ at:"2026-12-31 09:40:12", actor:"Harys", action:"LOGIN" }],
  settings: { collector:{ pollInterval:"60 seconds" } }
};

let server;
let baseUrl;
let storedState = null;
let applicationDataInitialized = false;
const applicationData = {
  databases:[],
  users:[],
  alerts:[],
  alertRules:[],
  maintenanceWindows:[],
  auditLogs:[],
  settings:{}
};
const metricSamples = [];
const testNodeId = "11111111-1111-4111-a111-111111111111";
const topologyView = {
  id:"view-id",
  slug:"prod-core",
  name:"Production core",
  environment:"prod",
  viewport:{ x:0, y:0, zoom:1 },
  nodes:[{
    id:testNodeId,
    view_id:"view-id",
    node_key:"inventory-db",
    label:"Inventory DB",
    node_type:"db",
    engine:"MYSQL",
    pos_x:20,
    pos_y:30,
    is_pinned:true,
    health_status:"offline",
    open_issues_cnt:1,
    targetDatabaseId:7,
    metadata_json:{ targetDatabaseId:7, throughput:0 }
  }],
  edges:[]
};

function mockDatabaseRow(record, fields, sortOrder) {
  const row = { sort_order:sortOrder, present_fields:Object.keys(record), extra_json:{} };
  for (const [key, column] of fields) row[column] = record[key] ?? null;
  return row;
}

function mockRecordFromInsert(values, fields) {
  const presentFields = new Set(values[1]);
  const record = JSON.parse(values[2]);
  fields.forEach(([key, , kind], index) => {
    if (!presentFields.has(key)) return;
    const value = values[index + 3];
    record[key] = kind === "json" && value !== null ? JSON.parse(value) : value;
  });
  return record;
}

before(async () => {
  const runQuery = async (query, values = []) => {
    if (query.includes("FROM master.app_data_state")) {
      return { rows:applicationDataInitialized ? [{ id:1 }] : [] };
    }
    if (query.includes("FROM master.monitored_databases AS target")) return { rows:[] };
    const collectionRead = Object.entries(applicationCollections).find(([, descriptor]) => query.includes(`FROM ${descriptor.table}`));
    if (collectionRead) {
      const [collection, descriptor] = collectionRead;
      return { rows:applicationData[collection].map((record, index) => mockDatabaseRow(record, descriptor.fields, index)) };
    }
    if (query.includes(`FROM ${auditLogDescriptor.table}`)) {
      return { rows:applicationData.auditLogs.map((record, index) => mockDatabaseRow(record, auditLogDescriptor.fields, index)) };
    }
    if (query.includes("FROM master.app_settings")) {
      return { rows:Object.entries(applicationData.settings).map(([setting_key, setting_json]) => ({ setting_key, setting_json })) };
    }
    if (query.includes("SELECT state")) {
      return { rows:storedState ? [{ state:storedState }] : [] };
    }
    if (query.includes("SELECT version")) {
      return { rows: [{ version:values[0] }] };
    }
    if (query.includes("FROM pg_stat_database AS stats")) {
      return { rows:[{
        database_name:"dbmonitoring",
        transactions_total:"120",
        rows_processed_total:"840",
        cache_hit_pct:99.2,
        active_sessions:3,
        database_size_bytes:"204800"
      }] };
    }
    if (query.includes("SELECT sampled_at, transactions_total")) {
      const previous = metricSamples[metricSamples.length - 1];
      return { rows:previous ? [previous] : [] };
    }
    if (query.includes("INSERT INTO resource.postgres_metric_samples")) {
      const sample = {
        sampled_at:values[0],
        host_cpu_pct:values[1],
        host_memory_pct:values[2],
        host_memory_used_bytes:values[3],
        host_memory_total_bytes:values[4],
        database_name:values[5],
        transactions_total:values[6],
        rows_processed_total:values[7],
        transactions_per_sec:values[8],
        rows_per_sec:values[9],
        cache_hit_pct:values[10],
        active_sessions:values[11],
        database_size_bytes:values[12]
      };
      metricSamples.push(sample);
      return { rows:[sample] };
    }
    if (query.includes("WITH windowed AS")) return { rows:metricSamples };
    if (query.includes("DELETE FROM resource.postgres_metric_samples")) return { rows:[] };
    if (query.includes("FROM master.topology_views")) {
      if (query.includes("SELECT slug, name, environment")) {
        return { rows:[{ slug:topologyView.slug, name:topologyView.name, environment:topologyView.environment }] };
      }
      return { rows:[{
        id:topologyView.id,
        slug:topologyView.slug,
        name:topologyView.name,
        environment:topologyView.environment,
        viewport_x:topologyView.viewport.x,
        viewport_y:topologyView.viewport.y,
        viewport_zoom:topologyView.viewport.zoom
      }] };
    }
    if (query.includes("FROM master.topology_nodes")) {
      if (query.includes("WHERE id = $1::uuid")) {
        return { rows:topologyView.nodes.filter(node => node.id === values[0]) };
      }
      if (query.includes("AS node_id")) {
        return { rows:topologyView.nodes.map(node => ({
          node_id:node.id, pos_x:node.pos_x, pos_y:node.pos_y, is_pinned:node.is_pinned
        })) };
      }
      return { rows:topologyView.nodes };
    }
    if (query.includes("FROM master.topology_edges")) {
      return { rows:topologyView.edges };
    }
    throw new Error(`Unexpected test query: ${query}`);
  };
  const pool = {
    query:runQuery,
    async connect() {
      return {
        async query(query, values = []) {
          if (query === "BEGIN" || query === "COMMIT" || query === "ROLLBACK" ||
              query.includes("INSERT INTO resource.topology_layout_history")) {
            return { rows:[], rowCount:1 };
          }
          if (query.includes("INSERT INTO master.app_data_state")) {
            applicationDataInitialized = true;
            return { rows:[], rowCount:1 };
          }
          const collectionDelete = Object.entries(applicationCollections).find(([, descriptor]) => query.includes(`DELETE FROM ${descriptor.table}`));
          if (collectionDelete) {
            applicationData[collectionDelete[0]] = [];
            return { rows:[], rowCount:1 };
          }
          if (query.includes(`DELETE FROM ${auditLogDescriptor.table}`)) {
            applicationData.auditLogs = [];
            return { rows:[], rowCount:1 };
          }
          if (query.includes("DELETE FROM master.app_settings")) {
            applicationData.settings = {};
            return { rows:[], rowCount:1 };
          }
          const collectionInsert = Object.entries(applicationCollections).find(([, descriptor]) => query.includes(`INSERT INTO ${descriptor.table}`));
          if (collectionInsert) {
            const [collection, descriptor] = collectionInsert;
            applicationData[collection].push(mockRecordFromInsert(values, descriptor.fields));
            return { rows:[], rowCount:1 };
          }
          if (query.includes(`INSERT INTO ${auditLogDescriptor.table}`)) {
            applicationData.auditLogs.push(mockRecordFromInsert(values, auditLogDescriptor.fields));
            return { rows:[], rowCount:1 };
          }
          if (query.includes("INSERT INTO master.app_settings")) {
            applicationData.settings[values[0]] = JSON.parse(values[1]);
            return { rows:[], rowCount:1 };
          }
          if (query.includes("SELECT id FROM master.topology_views")) return { rows:[{ id:topologyView.id }] };
          if (query.includes("UPDATE master.topology_nodes")) {
            const node = topologyView.nodes.find(item => item.id === values[3]);
            if (!node) return { rowCount:0 };
            Object.assign(node, { pos_x:values[0], pos_y:values[1], is_pinned:values[2] });
            return { rowCount:1 };
          }
          if (query.includes("UPDATE master.topology_views")) {
            topologyView.viewport = { x:values[0], y:values[1], zoom:values[2] };
            return { rowCount:1 };
          }
          if (query.includes("AS node_id")) {
            return { rows:topologyView.nodes.map(node => ({
              node_id:node.id, pos_x:node.pos_x, pos_y:node.pos_y, is_pinned:node.is_pinned
            })) };
          }
          throw new Error(`Unexpected test transaction query: ${query}`);
        },
        release() {}
      };
    }
  };
  server = createServer(pool);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  });
});

test("validates required application data collections", () => {
  assert.equal(isApplicationState(testState), true);
  assert.equal(isApplicationState({ ...testState, users:null }), false);
  assert.equal(isApplicationState({ ...testState, settings:[] }), false);
});

test("encrypts target passwords with authenticated encryption and calculates counter rates", () => {
  const previousKey = process.env.CREDENTIAL_ENCRYPTION_KEY;
  process.env.CREDENTIAL_ENCRYPTION_KEY = "11".repeat(32);
  try {
    const encrypted = encryptDatabasePassword("target-password");
    assert.notEqual(encrypted.ciphertext, "target-password");
    assert.deepEqual(decryptDatabaseCredential({
      username:"monitor",
      password_ciphertext:encrypted.ciphertext,
      password_nonce:encrypted.nonce,
      password_tag:encrypted.tag
    }), { username:"monitor", password:"target-password" });
    assert.equal(calculateTransactionsPerSecond("120", "20", new Date(0), new Date(10000)), 10);
    assert.equal(calculateTransactionsPerSecond("20", "120", new Date(0), new Date(10000)), 0);
  } finally {
    if (previousKey === undefined) delete process.env.CREDENTIAL_ENCRYPTION_KEY;
    else process.env.CREDENTIAL_ENCRYPTION_KEY = previousKey;
  }
});

test("parses Redis INFO fields without treating section headers as data", () => {
  assert.deepEqual(parseRedisInfo("# Clients\r\nconnected_clients:12\r\n\r\ntotal_commands_processed:345\r\n"), {
    connected_clients:"12",
    total_commands_processed:"345"
  });
});

test("persists and returns application state through the API", async () => {
  const emptyResponse = await fetch(`${baseUrl}/api/v1/state`);
  assert.equal(emptyResponse.status, 200);
  assert.equal(await emptyResponse.json(), null);

  const saveResponse = await fetch(`${baseUrl}/api/v1/state`, {
    method:"PUT",
    headers:{ "Content-Type":"application/json" },
    body:JSON.stringify(testState)
  });
  assert.equal(saveResponse.status, 200);
  assert.deepEqual(await saveResponse.json(), { saved:true });

  const loadResponse = await fetch(`${baseUrl}/api/v1/state`);
  assert.deepEqual(await loadResponse.json(), testState);
});

test("rejects invalid application state and exposes the registered app version", async () => {
  const invalidResponse = await fetch(`${baseUrl}/api/v1/state`, {
    method:"PUT",
    headers:{ "Content-Type":"application/json" },
    body:JSON.stringify({ databases:[] })
  });
  assert.equal(invalidResponse.status, 400);

  const versionResponse = await fetch(`${baseUrl}/api/v1/version`);
  assert.equal(versionResponse.status, 200);
  assert.match((await versionResponse.json()).version, /^\d+\.\d+\.\d+$/);
});

test("exposes target samples from the live monitoring endpoint", async () => {
  const response = await fetch(`${baseUrl}/api/v1/databases/live`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), []);
});

test("validates and persists topology layout and auto-layout updates", async () => {
  const update = {
    view_slug:"prod-core",
    viewport:{x:10,y:20,zoom:1.25},
    nodes:[{node_id:testNodeId,pos_x:140,pos_y:90,is_pinned:true}]
  };
  assert.equal(isTopologyLayoutUpdate(update), true);
  assert.equal(isTopologyLayoutUpdate({ ...update, nodes:[] }), false);
  assert.equal(isTopologyLayoutUpdate({ ...update, viewport:{x:0,y:0,zoom:5} }), false);

  const initial = await fetch(`${baseUrl}/api/v1/topology/views/prod-core`);
  assert.equal(initial.status, 200);
  assert.equal((await initial.json()).view.slug, "prod-core");
  const views = await fetch(`${baseUrl}/api/v1/topology/views`);
  assert.equal((await views.json()).views[0].slug, "prod-core");

  const save = await fetch(`${baseUrl}/api/v1/topology/nodes/positions`, {
    method:"PATCH",
    headers:{ "Content-Type":"application/json" },
    body:JSON.stringify(update)
  });
  assert.equal(save.status, 200);
  const savedView = (await save.json()).view;
  assert.equal(savedView.nodes[0].pos_x, 140);
  assert.equal(savedView.viewport.zoom, 1.25);

  const autoLayout = await fetch(`${baseUrl}/api/v1/topology/views/prod-core/auto-layout`, { method:"POST" });
  assert.equal(autoLayout.status, 200);
  assert.equal((await autoLayout.json()).view.nodes[0].pos_x, 1140);

  const issues = await fetch(`${baseUrl}/api/v1/topology/nodes/${testNodeId}/issues`);
  assert.equal(issues.status, 200);
  assert.deepEqual((await issues.json()).issues, []);
});

test("returns persisted live PostgreSQL metrics and validates chart ranges", async () => {
  const invalidRange = await fetch(`${baseUrl}/api/v1/metrics/postgres?range=all-time`);
  assert.equal(invalidRange.status, 400);

  const response = await fetch(`${baseUrl}/api/v1/metrics/postgres?range=1h`);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.source.type, "postgresql");
  assert.equal(result.source.database, "dbmonitoring");
  assert.equal(result.current.activeSessions, 3);
  assert.equal(result.metrics.length, 1);
  assert.equal(metricSamples.length, 1);
  assert.equal(typeof result.current.hostMemoryPct, "number");

  const invalidCustomRange = await fetch(`${baseUrl}/api/v1/metrics/postgres?from=invalid&to=invalid`);
  assert.equal(invalidCustomRange.status, 400);
});

test("serves the app entry point and direct metric routes", async () => {
  const homeResponse = await fetch(`${baseUrl}/`);
  assert.equal(homeResponse.status, 200);
  assert.match(await homeResponse.text(), /FerroDB Pulse/);

  const metricResponse = await fetch(`${baseUrl}/databases/1/metrics`);
  assert.equal(metricResponse.status, 200);
  assert.match(await metricResponse.text(), /id="app"/);

  const topologyResponse = await fetch(`${baseUrl}/topology/prod-core`);
  assert.equal(topologyResponse.status, 200);
  assert.match(await topologyResponse.text(), /id="topologyView"/);
});
