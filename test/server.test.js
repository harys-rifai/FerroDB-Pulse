const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { createServer, isApplicationState } = require("../server");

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

test("serves the app entry point and direct metric routes", async () => {
  const homeResponse = await fetch(`${baseUrl}/`);
  assert.equal(homeResponse.status, 200);
  assert.match(await homeResponse.text(), /FerroDB Pulse/);

  const metricResponse = await fetch(`${baseUrl}/databases/1/metrics`);
  assert.equal(metricResponse.status, 200);
  assert.match(await metricResponse.text(), /id="app"/);
});
