const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { createServer, isApplicationState, isTopologyLayoutUpdate } = require("../server");

const testState = {
  databases: [],
  users: [],
  alerts: [],
  alertRules: [],
  maintenanceWindows: [],
  auditLogs: [],
  settings: {}
};

let server;
let baseUrl;
let storedState = null;

before(async () => {
  const pool = {
    async query(query, values = []) {
      if (query.includes("SELECT state")) {
        return { rows: storedState ? [{ state:storedState }] : [] };
      }
      if (query.includes("SELECT version")) {
        return { rows: [{ version:values[0] }] };
      }
      if (query.includes("INSERT INTO public.app_state")) {
        storedState = JSON.parse(values[0]);
        return { rows: [] };
      }
      if (query.includes("UPDATE public.app_state")) {
        const slug = values[0];
        const view = JSON.parse(values[1]);
        storedState.topology ||= { views:{} };
        storedState.topology.views[slug] = view;
        return { rows:[{ id:1 }], rowCount:1 };
      }
      throw new Error(`Unexpected test query: ${query}`);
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

test("validates and persists topology layout and auto-layout updates", async () => {
  storedState.topology = {
    selectedSlug:"prod-core",
    views:{
      "prod-core":{
        slug:"prod-core",name:"Production core",environment:"prod",
        viewport:{x:0,y:0,zoom:1},
        nodes:[{id:"node-db",node_type:"db",pos_x:20,pos_y:30,is_pinned:true,targetDatabaseId:7}],
        edges:[]
      }
    }
  };
  const update = {
    view_slug:"prod-core",
    viewport:{x:10,y:20,zoom:1.25},
    nodes:[{node_id:"node-db",pos_x:140,pos_y:90,is_pinned:true}]
  };
  assert.equal(isTopologyLayoutUpdate(update), true);
  assert.equal(isTopologyLayoutUpdate({ ...update, nodes:[] }), false);
  assert.equal(isTopologyLayoutUpdate({ ...update, viewport:{x:0,y:0,zoom:5} }), false);

  const initial = await fetch(`${baseUrl}/api/v1/topology/views/prod-core`);
  assert.equal(initial.status, 200);
  assert.equal((await initial.json()).view.slug, "prod-core");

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

  const issues = await fetch(`${baseUrl}/api/v1/topology/nodes/node-db/issues`);
  assert.equal(issues.status, 200);
  assert.deepEqual((await issues.json()).issues, []);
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
