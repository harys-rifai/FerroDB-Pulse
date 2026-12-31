const dbIcons = {
  POSTGRES: '<svg viewBox="0 0 24 24"><path fill="#3a75a6" d="M12 2c-4.8 0-8 2.4-8 6.2 0 2.7 1.5 4.8 3.7 5.8-.4 2.2-.2 4.4.6 6.1.5 1 1.5 1.6 2.4.9.8-.6.7-2 .7-3.2 1.7 1.1 3.2 1 4.2-.1 1.1-1.2 1-3.1.9-4.7 2-.8 3.5-2.8 3.5-5.1C20 4.4 16.8 2 12 2Zm6 7.2c-.8-.1-1.5.1-2.1.5-.8-1.2-2.1-2-3.9-2-2.5 0-4.5 1.7-4.5 4.1 0 1.8 1 3 2.5 3.6-.2 1.4-.3 3.1-.1 4.1.1.5.4.8.7.5.5-.5.3-2 .5-3.2.8.4 1.7.6 2.7.5 1.7-.1 2.8-.9 3.3-2.1.3.8.9 1.3 1.6 1.3.5 0 .8-.4.7-.8-.1-.5-.7-.7-1.1-1.1.7-1.4.8-2.9.2-4.2.1-.5-.2-1.1-.5-1.2Z"/></svg>',
  REDIS: '<svg viewBox="0 0 24 24"><path fill="#c94b45" d="M12 3 3.5 7.2 12 11l8.5-3.8L12 3Zm-8.5 7v5L12 19l8.5-4v-5L12 14l-8.5-4Zm0 6.7V21l8.5 2 8.5-2v-4.3L12 21l-8.5-4.3Z"/><path fill="#fff" d="m8 9.2 4 1.8 4-1.8-4-1.8-4 1.8Zm0 6.5 4 1.8 4-1.8-4-1.8-4 1.8Z"/></svg>',
  ORACLE: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="10" ry="6" fill="#e56e5d"/><ellipse cx="12" cy="12" rx="6.5" ry="3.5" fill="#fff"/><text x="12" y="14" text-anchor="middle" font-size="5" fill="#e56e5d" font-family="Arial" font-weight="700">ORACLE</text></svg>',
  MYSQL: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="5" rx="8" ry="3" fill="#547e9f"/><path fill="#547e9f" d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/><path fill="#fff" d="M7 6.5c2.8.8 7.3.8 10 0v2.8c-2.8.8-7.2.8-10 0V6.5Z"/></svg>',
  MONGODB: '<svg viewBox="0 0 24 24"><path fill="#4e9b6c" d="M12 2c4.5 4.4 5.2 9.2 2.2 13.2-.8 1.1-1.5 1.8-2.2 2.3-.7-.5-1.4-1.2-2.2-2.3C6.8 11.2 7.5 6.4 12 2Z"/><path fill="#326b4b" d="M12 17.5v4h-1.5v-4.2c.5.3 1 .2 1.5.2Z"/></svg>',
  SQLSERVER: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3" fill="#b54d46"/><text x="12" y="16" text-anchor="middle" font-size="10" fill="#fff" font-family="Arial" font-weight="700">S</text></svg>'
};

let databases = [
  { id: 1, name:"core-banking", dbName:"core_banking", host:"10.0.1.15", port:5432, type:"POSTGRES", connections:42, tps:"1,250", status:"UP" },
  { id: 2, name:"sessions-cache", dbName:"db-0", host:"10.0.1.20", port:6379, type:"REDIS", connections:118, tps:"18,400", status:"UP" },
  { id: 3, name:"billing-oracle", dbName:"ORCLPROD", host:"10.0.1.30", port:1521, type:"ORACLE", connections:85, tps:"640", status:"UP", config:{ deployment:"on_premise", identifier:"service_name", protocol:"tcp", sysdba:false, collectSlowSql:true, slowSqlLimit:20, collectLocks:true } },
  { id: 4, name:"customer-db", dbName:"customers", host:"10.0.2.14", port:3306, type:"MYSQL", connections:67, tps:"2,180", status:"DEGRADED" },
  { id: 5, name:"analytics-store", dbName:"analytics", host:"10.0.3.8", port:27017, type:"MONGODB", connections:31, tps:"890", status:"UP" },
  { id: 6, name:"erp-mssql", dbName:"ERP_PROD", host:"10.0.4.21", port:1433, type:"SQLSERVER", connections:54, tps:"1,420", status:"UP" },
  { id: 7, name:"inventory-db", dbName:"inventory", host:"10.0.2.18", port:3306, type:"MYSQL", connections:0, tps:"0", status:"DOWN" },
  { id: 8, name:"session-replica", dbName:"db-2", host:"10.0.1.22", port:6379, type:"REDIS", connections:96, tps:"12,630", status:"UP" }
];

let users = [
  { id: 1, name:"Alex Morgan", username:"admin", email:"alex@ferrodb.local", password:"1234", role:"ADMIN", status:"Active", lastLogin:"Today, 09:42" },
  { id: 6, name:"Harys", username:"harys", email:"harys@ferrodb.local", password:"1234", role:"ADMIN", status:"Active", lastLogin:"Never" },
  { id: 2, name:"Sarah Chen", username:"sarah", email:"sarah.chen@ferrodb.local", password:"1234", role:"DBA", status:"Active", lastLogin:"Today, 08:18" },
  { id: 3, name:"Marcus Lee", username:"marcus", email:"marcus.lee@ferrodb.local", password:"1234", role:"DBA", status:"Active", lastLogin:"Yesterday, 17:05" },
  { id: 4, name:"Nina Patel", username:"nina", email:"nina.patel@ferrodb.local", password:"1234", role:"VIEWER", status:"Active", lastLogin:"Dec 29, 14:22" },
  { id: 5, name:"James Wilson", username:"james", email:"james.wilson@ferrodb.local", password:"1234", role:"VIEWER", status:"Disabled", lastLogin:"Dec 18, 11:36" }
];

let alerts = [
  { id: 1, ruleId:"db-down", severity:"Critical", database:"inventory-db", databaseId:7, title:"Database connection unavailable", message:"Connection refused at 10.0.2.18:3306", time:"6 minutes ago", metric:"db_down", value:"DOWN", state:"Firing" },
  { id: 2, ruleId:"memory-high", severity:"Warning", database:"customer-db", databaseId:4, title:"High memory utilization", message:"Memory usage exceeded 85% for 12 minutes", time:"18 minutes ago", metric:"mem_pct", value:"87%", state:"Acknowledged" },
  { id: 3, ruleId:"slow-query", severity:"Warning", database:"analytics-store", databaseId:5, title:"Slow query threshold reached", message:"12 queries exceeded 2,000 ms", time:"34 minutes ago", metric:"slow_query_count", value:"12", state:"Firing" },
  { id: 4, ruleId:"partition-created", severity:"Info", database:"core-banking", databaseId:1, title:"Partition created", message:"resource.db_metrics_2027_01 created successfully", time:"2 hours ago", metric:"maintenance", value:"OK", state:"Resolved" }
];

let alertRules = [
  { id:1, name:"Database unavailable", metric:"db_down", operator:"==", threshold:"DOWN", recovery:"UP", severity:"Critical", duration:60, cooldown:900, enabled:true, channels:["email","slack"] },
  { id:2, name:"High memory utilization", metric:"mem_pct", operator:">", threshold:85, recovery:75, severity:"Warning", duration:180, cooldown:900, enabled:true, channels:["email"] },
  { id:3, name:"Slow queries", metric:"slow_query_count", operator:">", threshold:10, recovery:5, severity:"Warning", duration:180, cooldown:600, enabled:true, channels:["slack"] }
];
let maintenanceWindows = [
  { id:1, databaseId:3, reason:"Quarterly Oracle patching", startsAt:"2027-01-05T01:00", endsAt:"2027-01-05T03:00" }
];
let auditLogs = [
  { at:"2026-12-31 09:40:12", actor:"Harys", action:"LOGIN", target:"Application", detail:"Successful sign in", level:"info" },
  { at:"2026-12-31 09:31:04", actor:"Sarah Chen", action:"UPDATE_DATABASE", target:"customer-db", detail:"Connection settings updated", level:"info" },
  { at:"2026-12-31 09:22:39", actor:"Harys", action:"ACKNOWLEDGE_ALERT", target:"customer-db", detail:"High memory utilization acknowledged", level:"warning" },
  { at:"2026-12-31 08:18:02", actor:"Alex Morgan", action:"CREATE_USER", target:"sarah.chen@ferrodb.local", detail:"Created DBA account", level:"info" }
];
let appSettings = {
  collector: { pollInterval:"60 seconds", connectionTimeout:5000, queryTimeout:8000, rawMetricRetention:90, historicalRollup:"1m → 5m → 1h → 1d" },
  notifications: { email:true, slack:true, telegram:false, webhook:false, webhookUrl:"", retryPolicy:"Exponential backoff · 5 attempts" }
};
let topologyState = { selectedSlug:"prod-core", views:{} };
let topologyViewOptions = [];
let topologySaveTimer = null;
let topologySaveStatus = "saved";
let topologyActiveTab = "issues";
let topologySelectedNodeId = null;
let suppressTopologyClick = false;
let topologyEventSource = null;
let topologyEventSlug = null;
let currentNavView = "dashboard";
let detailReturnView = "dashboard";
let selectedMetricRange = "1h";
let detailMetricsTimer = null;
let detailMetricsRequest = 0;
let detailMetricsErrorNotified = false;
let applicationStateLoaded = false;
let stateSaveQueue = Promise.resolve();
let liveDatabaseMetrics = new Map();
let liveMetricsRefreshTimer = null;
let liveMetricsErrorNotified = false;

const loginPage = document.getElementById("loginPage");
const app = document.getElementById("app");
const sessionKey = "ferrodb_pulse_session";
function currentSessionRole() {
  const session = JSON.parse(localStorage.getItem(sessionKey) || "{}");
  return users.find(user => user.username === session.username || user.email === session.username)?.role || session.role || "VIEWER";
}

function stopDetailMetricsPolling() {
  clearInterval(detailMetricsTimer);
  detailMetricsTimer = null;
  detailMetricsRequest++;
}

function showAuthenticatedWorkspace(username) {
  loginPage.classList.add("hidden");
  app.classList.remove("hidden");
  const sessionUser = users.find(user =>
    user.username === username || user.email?.toLowerCase() === String(username).toLowerCase()
  );
  if (sessionUser) {
    const profile = document.querySelector(".profile-button");
    if (profile) {
      const initials = sessionUser.name.split(" ").map(word => word[0]).join("").slice(0, 2).toUpperCase();
      profile.querySelector(".avatar").textContent = initials;
      profile.querySelector("strong").textContent = sessionUser.name;
      profile.querySelector("small").textContent = sessionUser.role === "ADMIN" ? "Administrator" : sessionUser.role;
    }
    document.querySelectorAll(".admin-only").forEach(element => element.classList.toggle("hidden", sessionUser.role !== "ADMIN"));
    document.querySelectorAll(".dba-admin-only").forEach(element => element.classList.toggle("hidden", !["ADMIN","DBA"].includes(sessionUser.role)));
    document.querySelectorAll(".management-control").forEach(element => element.classList.toggle("hidden", !["ADMIN","DBA"].includes(sessionUser.role)));
  }
  currentNavView = "dashboard";
  document.getElementById("dashboardView").classList.remove("hidden");
  document.getElementById("databaseView").classList.add("hidden");
  document.getElementById("topologyView").classList.add("hidden");
  document.getElementById("detailView").classList.add("hidden");
  document.getElementById("pageTitle").textContent = "Overview";
  document.querySelectorAll(".nav-item[data-view]").forEach(item => item.classList.toggle("active", item.dataset.view === "dashboard"));
  applyDashboardFilters();
}

function restoreSession() {
  const session = localStorage.getItem(sessionKey);
  if (session) {
    try {
      const { username } = JSON.parse(session);
      if (username) showAuthenticatedWorkspace(username);
    } catch {
      localStorage.removeItem(sessionKey);
    }
  }
}

function applicationStateSnapshot() {
  return { databases, users, alerts, alertRules, maintenanceWindows, auditLogs, settings:appSettings };
}

function saveApplicationState() {
  if (!applicationStateLoaded) return Promise.resolve();
  const snapshot = JSON.stringify(applicationStateSnapshot());
  stateSaveQueue = stateSaveQueue.catch(() => {}).then(async () => {
    const response = await fetch("/api/v1/state", {
      method:"PUT",
      headers:{ "Content-Type":"application/json" },
      body:snapshot,
      keepalive:true
    });
    if (!response.ok) throw new Error(`State save failed with HTTP ${response.status}`);
  });
  stateSaveQueue.catch(error => {
    console.error("Could not save application data to PostgreSQL:", error);
    toast("Could not save data to PostgreSQL. Check the server connection.");
  });
  return stateSaveQueue;
}

async function initializeApplicationState() {
  const [stateResponse, versionResponse] = await Promise.all([
    fetch("/api/v1/state"),
    fetch("/api/v1/version")
  ]);
  if (!stateResponse.ok || !versionResponse.ok) {
    throw new Error(`Application data API returned HTTP ${!stateResponse.ok ? stateResponse.status : versionResponse.status}`);
  }
  const savedState = await stateResponse.json();
  const version = await versionResponse.json();
  if (savedState) {
    databases = savedState.databases;
    users = savedState.users;
    alerts = savedState.alerts;
    alertRules = savedState.alertRules;
    maintenanceWindows = savedState.maintenanceWindows;
    auditLogs = savedState.auditLogs;
    appSettings = {
      ...appSettings,
      ...savedState.settings,
      collector: { ...appSettings.collector, ...savedState.settings.collector },
      notifications: { ...appSettings.notifications, ...savedState.settings.notifications }
    };
  }

  applicationStateLoaded = true;
  if (!savedState) await saveApplicationState();
  const viewsResponse = await fetch("/api/v1/topology/views");
  if (!viewsResponse.ok) throw new Error(`Topology views API returned HTTP ${viewsResponse.status}`);
  topologyViewOptions = (await viewsResponse.json()).views;
  const requestedSlug = window.location.pathname.match(/^\/topology\/([a-z0-9-]+)$/)?.[1];
  const topologySlug = requestedSlug || topologyViewOptions[0]?.slug;
  if (!topologySlug || !topologyViewOptions.some(view => view.slug === topologySlug)) {
    throw new Error(`Topology view '${topologySlug || ""}' is not configured`);
  }
  await loadTopologyView(topologySlug);
  document.getElementById("appVersion").textContent = version.version;
  renderDatabaseTable();
  await refreshLiveDatabaseMetrics();
  clearInterval(liveMetricsRefreshTimer);
  liveMetricsRefreshTimer = setInterval(() => refreshLiveDatabaseMetrics(), 10000);
  updateAlertBadge();
  restoreSession();

  const detailRoute = window.location.pathname.match(/^\/databases\/(\d+)\/metrics$/);
  if (detailRoute && !app.classList.contains("hidden")) {
    const params = new URLSearchParams(window.location.search);
    const range = params.get("range");
    if (range && ["1m","15m","1h","24h","7d","30d","90d"].includes(range)) selectedMetricRange = range;
    else if (params.has("from") && params.has("to")) selectedMetricRange = "custom";
    const routeDb = databases.find(item => item.id === Number(detailRoute[1]));
    if (routeDb) renderDetailPage(routeDb, false);
  }
  const topologyRoute = window.location.pathname.match(/^\/topology\/([a-z0-9-]+)$/);
  if (topologyRoute && !app.classList.contains("hidden")) {
    currentNavView = "topology";
    document.getElementById("dashboardView").classList.add("hidden");
    document.getElementById("databaseView").classList.add("hidden");
    document.getElementById("detailView").classList.add("hidden");
    document.getElementById("topologyView").classList.remove("hidden");
    document.getElementById("pageTitle").textContent = "Topology";
    document.querySelectorAll(".nav-item[data-view]").forEach(item => item.classList.toggle("active", item.dataset.view === "topology"));
    renderTopologyPage();
  }
}

async function loadTopologyView(slug) {
  const response = await fetch(`/api/v1/topology/views/${encodeURIComponent(slug)}`);
  if (!response.ok) throw new Error(`Topology API returned HTTP ${response.status}`);
  const result = await response.json();
  topologyState.views[slug] = result.view;
  topologyState.selectedSlug = slug;
}

const applicationStateReady = initializeApplicationState();
applicationStateReady.catch(error => {
  console.error("Could not initialize application data:", error);
  toast("Could not load data from PostgreSQL. Check DATABASE_URL and the server.");
});

document.getElementById("togglePassword").addEventListener("click", () => {
  const input = document.getElementById("loginPassword");
  input.type = input.type === "password" ? "text" : "password";
});
document.getElementById("loginForm").addEventListener("submit", (event) => {
  event.preventEventDefault;
});
// Keep submit behavior explicit to avoid browser validation surprises.
document.getElementById("loginForm").onsubmit = async (event) => {
  event.preventDefault();
  try {
    await applicationStateReady;
  } catch {
    toast("Sign-in is unavailable because application data could not be loaded.");
    return;
  }
  const button = event.currentTarget.querySelector(".sign-in");
  const username = document.getElementById("loginName").value.trim();
  const password = document.getElementById("loginPassword").value;
  const account = users.find(user =>
    user.status !== "Disabled" &&
    (user.username === username || user.email?.toLowerCase() === username.toLowerCase()) &&
    user.password === password
  );
  if (!account) {
    toast("Invalid username or password");
    document.getElementById("loginPassword").focus();
    return;
  }
  button.innerHTML = '<span>Signing in...</span><span class="arrow">···</span>';
  setTimeout(() => {
    account.lastLogin = "Just now";
    localStorage.setItem(sessionKey, JSON.stringify({ username: account.username || account.email, role: account.role }));
    recordAudit("LOGIN", "Application", "Successful sign in", "info", account.name);
    showAuthenticatedWorkspace(account.username || account.email);
    const route = window.location.pathname.match(/^\/databases\/(\d+)\/metrics$/);
    const routeDb = route && databases.find(item => item.id === Number(route[1]));
    if (routeDb) renderDetailPage(routeDb, false);
  }, 650);
};

function escapeTopologyText(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", "\"":"&quot;", "'":"&#39;"
  })[character]);
}

function selectedTopologyView() {
  return topologyState.views[topologyState.selectedSlug] || Object.values(topologyState.views)[0] || null;
}

function formatTopologyRate(value) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)} MB/s`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)} KB/s`;
  return `${value} B/s`;
}

function renderTopologyPage() {
  const view = document.getElementById("topologyView");
  const graph = selectedTopologyView();
  if (!graph) {
    view.innerHTML = `${pageHeader("Topology monitoring", "No topology view is configured", "", "")}<section class="database-panel"><p class="topology-empty">Create a topology view to map your services and database dependencies.</p></section>`;
    return;
  }
  topologyState.selectedSlug = graph.slug;
  const canSave = ["ADMIN","DBA"].includes(currentSessionRole());
  const saveLabel = !canSave ? "Local preview only" : topologySaveStatus === "saving" ? "Saving…" : topologySaveStatus === "unsaved" ? "Unsaved" : "Saved";
  view.innerHTML = `
    <div class="page-heading topology-heading">
      <div><h1>Topology monitoring</h1><p>${escapeTopologyText(graph.name)} · ${escapeTopologyText(graph.environment)} environment · demo metrics</p></div>
      <div class="topology-toolbar">
        <label class="topology-view-picker"><span>View</span><select id="topologyViewSelect">${topologyViewOptions.map(option => `<option value="${escapeTopologyText(option.slug)}" ${option.slug === graph.slug ? "selected" : ""}>${escapeTopologyText(option.name)}</option>`).join("")}</select></label>
        <button class="secondary-button" id="topologyZoomOut" aria-label="Zoom out">−</button>
        <span class="topology-zoom">${Math.round(graph.viewport.zoom * 100)}%</span>
        <button class="secondary-button" id="topologyZoomIn" aria-label="Zoom in">+</button>
        <button class="secondary-button" id="topologyFit">Fit to screen</button>
        <button class="primary-button management-control" id="topologyAutoLayout">Auto-layout</button>
        <span class="topology-save-state ${topologySaveStatus}"><i></i><span>${saveLabel}</span><button class="topology-retry ${topologySaveStatus === "unsaved" && canSave ? "" : "hidden"}" id="topologyRetry">Retry</button></span>
      </div>
    </div>
    <div class="topology-legend">
      <span><i class="online"></i>Online</span><span><i class="degraded"></i>Degraded</span><span><i class="offline"></i>Offline</span>
      <small>${graph.nodes.length} nodes · ${graph.edges.length} connections · Scroll to zoom, drag empty space to pan</small>
    </div>
    <div class="topology-layout ${topologySelectedNodeId ? "with-drawer" : ""}">
      <section class="topology-canvas-panel">
        <div class="topology-canvas-wrap">
          <svg id="topologyCanvas" class="topology-canvas" viewBox="0 0 1380 820" role="img" aria-label="Interactive service topology">
            <defs><pattern id="topologyGrid" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#dfe8e3"/></pattern></defs>
            <rect class="topology-grid-bg" width="1380" height="820" fill="url(#topologyGrid)"/>
            <g id="topologyViewport" transform="translate(${graph.viewport.x} ${graph.viewport.y}) scale(${graph.viewport.zoom})">
              <g class="topology-edge-layer">${graph.edges.map(edge => {
                const source = graph.nodes.find(node => node.id === edge.source_node_id);
                const target = graph.nodes.find(node => node.id === edge.target_node_id);
                if (!source || !target) return "";
                const sx = source.pos_x + 184, sy = source.pos_y + 43, tx = target.pos_x, ty = target.pos_y + 43;
                const bend = Math.max(55, (tx - sx) * 0.48);
                const path = `M ${sx} ${sy} C ${sx + bend} ${sy}, ${tx - bend} ${ty}, ${tx} ${ty}`;
                return `<g class="topology-edge-group"><path id="path-${escapeTopologyText(edge.id)}" class="topology-edge ${escapeTopologyText(edge.status)}" data-edge-id="${escapeTopologyText(edge.id)}" d="${path}"/><path class="topology-edge-flow ${escapeTopologyText(edge.status)}" d="${path}"/>${edge.status !== "offline" ? `<circle class="topology-particle" r="3"><animateMotion dur="${edge.status === "degraded" ? "3.2" : "2.2"}s" repeatCount="indefinite"><mpath href="#path-${escapeTopologyText(edge.id)}"/></animateMotion></circle>` : ""}<text class="topology-edge-label" x="${(sx + tx) / 2}" y="${(sy + ty) / 2 - 9}">${escapeTopologyText(edge.latency_ms)} ms · ${escapeTopologyText(edge.rps_or_tps)}</text></g>`;
              }).join("")}</g>
              <g class="topology-node-layer">${graph.nodes.map(node => `<g class="topology-node ${escapeTopologyText(node.health_status)}" data-node-id="${escapeTopologyText(node.id)}" transform="translate(${node.pos_x} ${node.pos_y})" role="button" tabindex="0" aria-label="${escapeTopologyText(node.label)}, ${escapeTopologyText(node.node_type)}, ${escapeTopologyText(node.health_status)}">
                <rect class="topology-node-card" width="184" height="86" rx="11"/>
                <circle class="topology-node-icon" cx="25" cy="25" r="15"/>
                <text class="topology-node-icon-text" x="25" y="29">${escapeTopologyText(({client:"CL",gateway:"GW",proxy:"LB",app:"APP",api:"API",db:node.engine?.slice(0,2) || "DB"})[node.node_type] || "•")}</text>
                <text class="topology-node-label" x="48" y="23">${escapeTopologyText(node.label.length > 17 ? `${node.label.slice(0,16)}…` : node.label)}</text>
                <text class="topology-node-type" x="48" y="41">${escapeTopologyText(node.engine || node.node_type.toUpperCase())}</text>
                <circle class="topology-health-dot" cx="15" cy="68" r="4"/>
                <text class="topology-node-status" x="25" y="72">${escapeTopologyText(node.health_status.toUpperCase())}</text>
                <text class="topology-node-rate" x="176" y="72" text-anchor="end">${escapeTopologyText(node.metadata_json.throughput)} ${escapeTopologyText(node.metadata_json.throughputUnit)}</text>
                ${node.open_issues_cnt ? `<circle class="topology-issue-badge" cx="168" cy="17" r="10"/><text class="topology-issue-count" x="168" y="21" text-anchor="middle">${node.open_issues_cnt}</text>` : ""}
              </g>`).join("")}</g>
            </g>
          </svg>
          <div id="topologyTooltip" class="topology-tooltip hidden"></div>
          <div class="topology-canvas-hint">${canSave ? "Drag nodes to arrange · Changes save automatically" : "Drag is local preview only for viewer role"}</div>
        </div>
      </section>
      <aside id="topologyDrawer" class="topology-drawer ${topologySelectedNodeId ? "" : "hidden"}"></aside>
    </div>`;

  attachTopologyCanvasInteractions(graph);
  connectTopologyEvents(graph.slug);
  view.querySelector("#topologyViewSelect").addEventListener("change", async event => {
    try {
      topologySelectedNodeId = null;
      await loadTopologyView(event.currentTarget.value);
      history.pushState({ view:"topology" }, "", `/topology/${topologyState.selectedSlug}`);
      renderTopologyPage();
    } catch (error) {
      console.error("Could not load topology view:", error);
      toast("Could not load the selected topology view.");
    }
  });
  view.querySelector("#topologyZoomOut").addEventListener("click", () => changeTopologyZoom(graph, 1 / 1.2));
  view.querySelector("#topologyZoomIn").addEventListener("click", () => changeTopologyZoom(graph, 1.2));
  view.querySelector("#topologyFit").addEventListener("click", () => {
    graph.viewport = { x:0, y:0, zoom:1 };
    updateTopologyViewport(graph);
    scheduleTopologySave(true);
  });
  view.querySelector("#topologyAutoLayout").addEventListener("click", autoLayoutTopologyView);
  view.querySelector("#topologyRetry").addEventListener("click", () => persistTopologyLayout());
  if (topologySelectedNodeId) renderTopologyDrawer(graph, topologySelectedNodeId);
}

function connectTopologyEvents(slug) {
  if (topologyEventSource && topologyEventSlug === slug) return;
  topologyEventSource?.close();
  const source = new EventSource(`/api/v1/topology/views/${encodeURIComponent(slug)}/events`);
  source.addEventListener("topology", event => {
    try {
      const update = JSON.parse(event.data);
      if (!update.view || update.view.slug !== slug) return;
      topologyState.views[slug] = update.view;
      if (topologyState.selectedSlug === slug && !document.getElementById("topologyView").classList.contains("hidden")) {
        renderTopologyPage();
      }
    } catch (error) {
      console.error("Could not apply topology update:", error);
    }
  });
  topologyEventSource = source;
  topologyEventSlug = slug;
}

function topologySvgPoint(event, svg) {
  const point = svg.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  return point.matrixTransform(svg.getScreenCTM().inverse());
}

function topologyWorldPoint(point, graph) {
  return { x:(point.x - graph.viewport.x) / graph.viewport.zoom, y:(point.y - graph.viewport.y) / graph.viewport.zoom };
}

function topologyEdgePath(edge, graph) {
  const source = graph.nodes.find(node => node.id === edge.source_node_id);
  const target = graph.nodes.find(node => node.id === edge.target_node_id);
  if (!source || !target) return "";
  const sx = source.pos_x + 184, sy = source.pos_y + 43, tx = target.pos_x, ty = target.pos_y + 43;
  const bend = Math.max(55, (tx - sx) * 0.48);
  return `M ${sx} ${sy} C ${sx + bend} ${sy}, ${tx - bend} ${ty}, ${tx} ${ty}`;
}

function updateTopologyViewport(graph) {
  const transform = document.getElementById("topologyViewport");
  if (transform) transform.setAttribute("transform", `translate(${graph.viewport.x} ${graph.viewport.y}) scale(${graph.viewport.zoom})`);
  const zoom = document.querySelector(".topology-zoom");
  if (zoom) zoom.textContent = `${Math.round(graph.viewport.zoom * 100)}%`;
}

function updateTopologyGraph(graph) {
  graph.nodes.forEach(node => {
    const element = document.querySelector(`.topology-node[data-node-id="${node.id}"]`);
    if (element) element.setAttribute("transform", `translate(${node.pos_x} ${node.pos_y})`);
  });
  graph.edges.forEach(edge => {
    const path = topologyEdgePath(edge, graph);
    document.getElementById(`path-${edge.id}`)?.setAttribute("d", path);
    document.querySelector(`.topology-edge-flow[data-edge-id="${edge.id}"]`)?.setAttribute("d", path);
    const label = document.getElementById(`path-${edge.id}`)?.closest(".topology-edge-group")?.querySelector(".topology-edge-label");
    if (label) {
      const source = graph.nodes.find(node => node.id === edge.source_node_id);
      const target = graph.nodes.find(node => node.id === edge.target_node_id);
      label.setAttribute("x", String((source.pos_x + 184 + target.pos_x) / 2));
      label.setAttribute("y", String((source.pos_y + target.pos_y) / 2 + 34));
    }
  });
}

function attachTopologyCanvasInteractions(graph) {
  const svg = document.getElementById("topologyCanvas");
  const tooltip = document.getElementById("topologyTooltip");
  let interaction = null;
  let pendingNodeClickId = null;
  svg.addEventListener("pointerdown", event => {
    const point = topologySvgPoint(event, svg);
    const nodeElement = event.target.closest(".topology-node");
    if (nodeElement) {
      const node = graph.nodes.find(item => item.id === nodeElement.dataset.nodeId);
      if (!node) return;
      pendingNodeClickId = node.id;
      const world = topologyWorldPoint(point, graph);
      interaction = { mode:"node", nodeId:node.id, startPoint:point, offsetX:world.x - node.pos_x, offsetY:world.y - node.pos_y, moved:false };
      svg.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    pendingNodeClickId = null;
    interaction = { mode:"pan", point, startPoint:point, viewportX:graph.viewport.x, viewportY:graph.viewport.y, moved:false };
    svg.setPointerCapture(event.pointerId);
  });
  svg.addEventListener("pointermove", event => {
    const point = topologySvgPoint(event, svg);
    if (interaction && !interaction.moved &&
        Math.hypot(point.x - interaction.startPoint.x, point.y - interaction.startPoint.y) < 4) return;
    if (interaction && !interaction.moved) pendingNodeClickId = null;
    if (interaction?.mode === "node") {
      const world = topologyWorldPoint(point, graph);
      const node = graph.nodes.find(item => item.id === interaction.nodeId);
      if (!node) return;
      node.pos_x = Math.max(0, Math.min(1180, world.x - interaction.offsetX));
      node.pos_y = Math.max(0, Math.min(720, world.y - interaction.offsetY));
      interaction.moved = true;
      updateTopologyGraph(graph);
      if (["ADMIN","DBA"].includes(currentSessionRole())) scheduleTopologySave();
      return;
    }
    if (interaction?.mode === "pan") {
      graph.viewport.x = interaction.viewportX + point.x - interaction.point.x;
      graph.viewport.y = interaction.viewportY + point.y - interaction.point.y;
      interaction.moved = true;
      updateTopologyViewport(graph);
      if (["ADMIN","DBA"].includes(currentSessionRole())) scheduleTopologySave();
      return;
    }
    const nodeElement = event.target.closest(".topology-node");
    if (!nodeElement) return;
    const node = graph.nodes.find(item => item.id === nodeElement.dataset.nodeId);
    if (!node) return;
    tooltip.innerHTML = `<strong>${escapeTopologyText(node.label)}</strong><span>${escapeTopologyText(node.node_type)} · ${escapeTopologyText(node.health_status)}</span><span>p95 ${escapeTopologyText(node.metadata_json.latencyMs)} ms · ${escapeTopologyText(node.metadata_json.throughput)} ${escapeTopologyText(node.metadata_json.throughputUnit)}</span><span>RX ${formatTopologyRate(node.metadata_json.rxBps)} · TX ${formatTopologyRate(node.metadata_json.txBps)}</span>`;
    const wrapRect = svg.parentElement.getBoundingClientRect();
    tooltip.style.left = `${event.clientX - wrapRect.left + 12}px`;
    tooltip.style.top = `${event.clientY - wrapRect.top + 12}px`;
    tooltip.classList.remove("hidden");
  });
  const stopInteraction = event => {
    if (!interaction) return;
    const moved = interaction.moved;
    interaction = null;
    suppressTopologyClick = moved;
    if (moved) pendingNodeClickId = null;
    if (moved) window.setTimeout(() => { suppressTopologyClick = false; }, 0);
    if (moved && ["ADMIN","DBA"].includes(currentSessionRole())) scheduleTopologySave(true);
    else if (moved) updateTopologySaveState("saved");
    if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
  };
  svg.addEventListener("pointerup", stopInteraction);
  svg.addEventListener("pointercancel", stopInteraction);
  svg.addEventListener("pointerleave", () => tooltip.classList.add("hidden"));
  svg.addEventListener("click", event => {
    if (suppressTopologyClick) {
      suppressTopologyClick = false;
      return;
    }
    const nodeElement = event.target.closest(".topology-node");
    const nodeId = nodeElement?.dataset.nodeId || pendingNodeClickId;
    pendingNodeClickId = null;
    if (nodeId) {
      topologySelectedNodeId = nodeId;
      renderTopologyDrawer(graph, topologySelectedNodeId);
      document.querySelector(".topology-layout").classList.add("with-drawer");
      document.getElementById("topologyDrawer").classList.remove("hidden");
    }
  });
  svg.addEventListener("keydown", event => {
    if ((event.key === "Enter" || event.key === " ") && event.target.matches(".topology-node")) {
      event.preventDefault();
      topologySelectedNodeId = event.target.dataset.nodeId;
      renderTopologyDrawer(graph, topologySelectedNodeId);
      document.querySelector(".topology-layout").classList.add("with-drawer");
    }
  });
  svg.addEventListener("wheel", event => {
    event.preventDefault();
    const point = topologySvgPoint(event, svg);
    const before = topologyWorldPoint(point, graph);
    const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
    graph.viewport.zoom = Math.max(0.25, Math.min(2.5, graph.viewport.zoom * factor));
    graph.viewport.x = point.x - before.x * graph.viewport.zoom;
    graph.viewport.y = point.y - before.y * graph.viewport.zoom;
    updateTopologyViewport(graph);
    if (["ADMIN","DBA"].includes(currentSessionRole())) scheduleTopologySave();
  }, { passive:false });
}

function changeTopologyZoom(graph, factor) {
  const nextZoom = Math.max(0.25, Math.min(2.5, graph.viewport.zoom * factor));
  const center = { x:690, y:410 };
  const world = topologyWorldPoint(center, graph);
  graph.viewport.zoom = nextZoom;
  graph.viewport.x = center.x - world.x * nextZoom;
  graph.viewport.y = center.y - world.y * nextZoom;
  updateTopologyViewport(graph);
  scheduleTopologySave(true);
}

function updateTopologySaveState(status) {
  topologySaveStatus = status;
  const label = document.querySelector(".topology-save-state");
  if (!label) return;
  label.className = `topology-save-state ${status}`;
  label.querySelector("span").textContent = status === "saving" ? "Saving…" : status === "unsaved" ? "Unsaved" : "Saved";
  label.querySelector("button").classList.toggle("hidden", status !== "unsaved" || !["ADMIN","DBA"].includes(currentSessionRole()));
}

function scheduleTopologySave(flush = false) {
  if (!["ADMIN","DBA"].includes(currentSessionRole())) {
    updateTopologySaveState("saved");
    return;
  }
  updateTopologySaveState("saving");
  clearTimeout(topologySaveTimer);
  topologySaveTimer = setTimeout(() => persistTopologyLayout(), flush ? 0 : 300);
}

async function persistTopologyLayout() {
  const graph = selectedTopologyView();
  if (!graph) return;
  try {
    const response = await fetch("/api/v1/topology/nodes/positions", {
      method:"PATCH",
      headers:{ "Content-Type":"application/json" },
      body:JSON.stringify({
        view_slug:graph.slug,
        viewport:graph.viewport,
        nodes:graph.nodes.map(node => ({ node_id:node.id, pos_x:node.pos_x, pos_y:node.pos_y, is_pinned:node.is_pinned }))
      })
    });
    if (!response.ok) throw new Error(`Layout save failed with HTTP ${response.status}`);
    await response.json();
    topologySaveStatus = "saved";
    updateTopologySaveState("saved");
  } catch (error) {
    console.error("Could not save topology layout:", error);
    updateTopologySaveState("unsaved");
    toast("Topology layout was not saved. Retry when the server is available.");
  }
}

async function autoLayoutTopologyView() {
  const graph = selectedTopologyView();
  if (!graph) return;
  updateTopologySaveState("saving");
  try {
    const response = await fetch(`/api/v1/topology/views/${encodeURIComponent(graph.slug)}/auto-layout`, { method:"POST" });
    if (!response.ok) throw new Error(`Auto-layout failed with HTTP ${response.status}`);
    const result = await response.json();
    topologyState.views[graph.slug] = result.view;
    topologySaveStatus = "saved";
    renderTopologyPage();
    toast("Topology auto-layout saved");
  } catch (error) {
    console.error("Could not auto-layout topology:", error);
    updateTopologySaveState("unsaved");
    toast("Could not save auto-layout. Retry the layout after reconnecting.");
  }
}

function renderTopologyDrawer(graph, nodeId) {
  const drawer = document.getElementById("topologyDrawer");
  const node = graph.nodes.find(item => item.id === nodeId);
  if (!drawer || !node) return;
  const tabs = ["issues","metrics","dependencies","actions"];
  const incoming = graph.edges.filter(edge => edge.target_node_id === node.id);
  const outgoing = graph.edges.filter(edge => edge.source_node_id === node.id);
  const database = node.targetDatabaseId ? databases.find(item => item.id === node.targetDatabaseId) : null;
  const nodeAlerts = alerts.filter(alert => alert.databaseId === node.targetDatabaseId && ["Firing","Acknowledged","Silenced"].includes(alert.state));
  const tabContent = topologyActiveTab === "issues"
    ? nodeAlerts.length ? nodeAlerts.map(alert => `<article class="topology-issue"><span class="severity ${alert.severity.toLowerCase()}">${escapeTopologyText(alert.severity)}</span><strong>${escapeTopologyText(alert.title)}</strong><small>${escapeTopologyText(alert.message)}</small><div>${escapeTopologyText(alert.state)} · ${escapeTopologyText(alert.time)}</div>${alert.state === "Firing" ? `<button class="table-action" data-topology-ack="${alert.id}">Acknowledge</button>` : ""}</article>`).join("") : `<p class="topology-empty">No active issues for this node.</p>`
    : topologyActiveTab === "metrics"
      ? `<div class="topology-drawer-metrics">${[
          ["Status",node.health_status],["p95 latency",`${node.metadata_json.latencyMs} ms`],
          [node.metadata_json.throughputUnit,node.metadata_json.throughput],
          ["RX",formatTopologyRate(node.metadata_json.rxBps)],["TX",formatTopologyRate(node.metadata_json.txBps)],
          ["Errors",`${node.metadata_json.errorRatePct}%`],["CPU",`${node.metadata_json.cpuPct}%`],["Memory",`${node.metadata_json.memPct}%`]
        ].map(([label,value]) => `<div><small>${escapeTopologyText(label)}</small><strong>${escapeTopologyText(value)}</strong></div>`).join("")}</div>`
      : topologyActiveTab === "dependencies"
        ? `<div class="topology-dependency-list">${[
            ...incoming.map(edge => ({direction:"Upstream",node:graph.nodes.find(item => item.id === edge.source_node_id),edge})),
            ...outgoing.map(edge => ({direction:"Downstream",node:graph.nodes.find(item => item.id === edge.target_node_id),edge}))
          ].filter(item => item.node).map(item => `<article><small>${item.direction} · ${escapeTopologyText(item.edge.protocol)}</small><strong>${escapeTopologyText(item.node.label)}</strong><span class="status ${item.edge.status === "offline" ? "down" : item.edge.status}">${escapeTopologyText(item.edge.status)}</span></article>`).join("") || `<p class="topology-empty">No dependencies are connected.</p>`}</div>`
        : `<div class="topology-action-list"><button class="secondary-button" id="topologyForceProbe">Force probe</button><button class="secondary-button" id="topologySilence">Silence firing alerts for 1 hour</button>${database ? `<button class="primary-button" id="topologyHistorical">Open historical graph</button>` : ""}<p>Probe and notification actions are demo-only; no collector or dispatcher is configured.</p></div>`;

  drawer.innerHTML = `<div class="topology-drawer-head"><div><span class="topology-drawer-type">${escapeTopologyText(node.node_type.toUpperCase())}${node.engine ? ` · ${escapeTopologyText(node.engine)}` : ""}</span><h2>${escapeTopologyText(node.label)}</h2><span class="status ${node.health_status === "offline" ? "down" : node.health_status}">${escapeTopologyText(node.health_status)}</span></div><button class="modal-close" id="topologyDrawerClose" aria-label="Close inspector">×</button></div>
    <div class="topology-tabs">${tabs.map(tab => `<button class="${topologyActiveTab === tab ? "active" : ""}" data-topology-tab="${tab}">${tab[0].toUpperCase()}${tab.slice(1)}</button>`).join("")}</div>
    <div class="topology-drawer-body">${tabContent}</div>`;
  drawer.querySelector("#topologyDrawerClose").addEventListener("click", () => {
    topologySelectedNodeId = null;
    drawer.classList.add("hidden");
    document.querySelector(".topology-layout").classList.remove("with-drawer");
  });
  drawer.querySelectorAll("[data-topology-tab]").forEach(button => button.addEventListener("click", () => {
    topologyActiveTab = button.dataset.topologyTab;
    renderTopologyDrawer(graph, nodeId);
  }));
  drawer.querySelectorAll("[data-topology-ack]").forEach(button => button.addEventListener("click", () => {
    const alert = alerts.find(item => item.id === Number(button.dataset.topologyAck));
    if (alert) {
      alert.state = "Acknowledged";
      recordAudit("ACKNOWLEDGE_ALERT", alert.database, alert.title, "warning");
      updateAlertBadge();
      saveApplicationState();
      renderTopologyDrawer(graph, nodeId);
    }
  }));
  drawer.querySelector("#topologyForceProbe")?.addEventListener("click", () => toast("Force probe is demo-only; no collector is configured"));
  drawer.querySelector("#topologySilence")?.addEventListener("click", () => {
    const firing = alerts.filter(alert => alert.databaseId === node.targetDatabaseId && alert.state === "Firing");
    if (!firing.length) { toast("No firing alerts to silence"); return; }
    const until = new Date(Date.now() + 3600000).toLocaleTimeString([], { hour:"2-digit", minute:"2-digit" });
    firing.forEach(alert => { alert.state = "Silenced"; alert.silenceUntil = until; });
    recordAudit("SILENCE_ALERT", node.label, "Topology inspector silenced firing alerts for one hour", "warning");
    updateAlertBadge();
    saveApplicationState();
    renderTopologyDrawer(graph, nodeId);
    toast("Firing alerts silenced for 1 hour");
  });
  drawer.querySelector("#topologyHistorical")?.addEventListener("click", () => {
    if (database) renderDetailPage(database);
  });
}

function renderDatabaseTable(list = databases) {
  const tbody = document.getElementById("databaseTable");
  if (!tbody) return;
  tbody.innerHTML = list.map(db => {
    const live = liveDatabaseMetrics.get(db.id);
    const status = live?.status || "CHECKING";
    const connections = live?.connections;
    const tps = live?.tps;
    const error = live?.error || "";
    return `<tr>
      <td><div class="db-name"><button class="db-logo ${databaseAlertClass(db.id)}" data-detail="${db.id}" aria-label="Open ${db.name}">${dbIcons[db.type] || dbIcons.MYSQL}</button><div><strong>${db.name}</strong><small>${db.dbName}</small></div></div></td>
      <td><span class="host">${db.host}:${db.port}</span></td>
      <td><span class="engine-badge">${db.type === "MYSQL" ? "MYSQL" : db.type}</span></td>
      <td>${connections === null || connections === undefined ? "—" : Number(connections).toLocaleString()}</td>
      <td>${tps === null || tps === undefined ? "—" : Number(tps).toLocaleString(undefined, { maximumFractionDigits:2 })}</td>
      <td><span class="status ${status.toLowerCase()}" title="${escapeTopologyText(error || (live?.checkedAt ? `Last checked ${new Date(live.checkedAt).toLocaleString()}` : "Waiting for the first live sample"))}">${status}</span></td>
      <td><button class="row-menu" data-detail="${db.id}" aria-label="Database actions">•••</button></td>
    </tr>`;
  }).join("");
  document.getElementById("tableCount").textContent = `Showing ${list.length} of ${databases.length} databases`;
  document.getElementById("sideDbCount").textContent = databases.length;
  document.getElementById("totalDbValue").textContent = databases.length;
  document.querySelectorAll("[data-detail]").forEach(button => button.addEventListener("click", () => openDetail(Number(button.dataset.detail))));
}

function databaseAlertClass(dbId) {
  const firing = alerts.find(alert => alert.databaseId === dbId && alert.state === "Firing");
  if (!firing) return "";
  return firing.severity === "Critical" ? "critical-indicator" : "warning-indicator";
}

function refreshAlertDatabaseIndicators() {
  renderDatabaseTable();
  if (currentNavView === "databases") renderDatabasesPage();
}
function applyDashboardFilters() {
  const value = document.getElementById("databaseSearch").value.toLowerCase();
  const status = document.getElementById("dashboardStatusFilter").value;
  renderDatabaseTable(databases.filter(db =>
    `${db.name} ${db.host} ${db.type} ${db.dbName}`.toLowerCase().includes(value) &&
    (!status || (liveDatabaseMetrics.get(db.id)?.status || "CHECKING") === status)
  ));
}
document.getElementById("databaseSearch").addEventListener("input", applyDashboardFilters);
document.getElementById("dashboardStatusFilter").addEventListener("change", applyDashboardFilters);
async function refreshLiveDatabaseMetrics(force = false) {
  try {
    const response = await fetch(force ? "/api/v1/databases/live/refresh" : "/api/v1/databases/live", {
      method:force ? "POST" : "GET"
    });
    if (!response.ok) throw new Error(`Live database metrics API returned HTTP ${response.status}`);
    const metrics = await response.json();
    if (!Array.isArray(metrics)) throw new Error("Live database metrics API returned an invalid response");
    liveDatabaseMetrics = new Map(metrics.map(metric => [metric.id, metric]));
    liveMetricsErrorNotified = false;
    if (currentNavView === "dashboard") applyDashboardFilters();
    else renderDatabaseTable();
    if (currentNavView === "databases") {
      const search = document.getElementById("inventorySearch")?.value.toLowerCase() || "";
      const engine = document.getElementById("inventoryEngineFilter")?.value || "";
      renderInventoryTable(databases.filter(db =>
        `${db.name} ${db.host} ${db.type} ${db.dbName}`.toLowerCase().includes(search) && (!engine || db.type === engine)
      ));
    }
    return true;
  } catch (error) {
    console.error("Could not refresh live target metrics:", error);
    if (force || !liveMetricsErrorNotified) toast("Live target metrics could not be refreshed.");
    liveMetricsErrorNotified = true;
    return false;
  }
}
document.getElementById("refreshButton").addEventListener("click", async event => {
  event.currentTarget.style.transform = "rotate(180deg)";
  setTimeout(() => event.currentTarget.style.transform = "", 350);
  await refreshLiveDatabaseMetrics(true);
});

document.querySelectorAll(".nav-item[data-view]").forEach(item => item.addEventListener("click", () => {
  stopDetailMetricsPolling();
  document.querySelectorAll(".nav-item").forEach(nav => nav.classList.remove("active"));
  item.classList.add("active");
  const view = item.dataset.view;
  const session = JSON.parse(localStorage.getItem(sessionKey) || "{}");
  const currentUser = users.find(user => user.username === session.username || user.email === session.username);
  if ((view === "users" || view === "audit") && currentUser?.role !== "ADMIN") {
    toast("This menu is available to administrators only");
    return;
  }
  currentNavView = view;
  if (view !== "topology" && topologyEventSource) {
    topologyEventSource.close();
    topologyEventSource = null;
    topologyEventSlug = null;
  }
  const title = view === "dashboard" ? "Overview" : view.charAt(0).toUpperCase() + view.slice(1);
  document.getElementById("pageTitle").textContent = title;
  document.querySelector(".sidebar").classList.remove("open");
  if (view === "topology") {
    history.pushState({ view:"topology" }, "", `/topology/${topologyState.selectedSlug}`);
  } else if (window.location.pathname.startsWith("/topology/")) {
    history.pushState({ view }, "", "/");
  }

  document.getElementById("dashboardView").classList.toggle("hidden", view !== "dashboard");
  document.getElementById("databaseView").classList.toggle("hidden", view === "dashboard" || view === "topology");
  document.getElementById("topologyView").classList.toggle("hidden", view !== "topology");
  document.getElementById("detailView").classList.add("hidden");

  if (view === "databases") renderDatabasesPage();
  if (view === "users") renderUsersPage();
  if (view === "audit") renderAuditPage();
  if (view === "alerts") renderAlertsPage();
  if (view === "settings") renderSettingsPage();
  if (view === "dashboard") applyDashboardFilters();
  if (view === "topology") renderTopologyPage();
}));
document.getElementById("mobileMenu").addEventListener("click", () => document.querySelector(".sidebar").classList.toggle("open"));
document.querySelector(".topbar-actions .icon-button").addEventListener("click", () => {
  document.querySelector('[data-view="alerts"]').click();
});
const profileMenuButton = document.getElementById("profileMenuButton");
const profileDropdown = document.getElementById("profileDropdown");
profileMenuButton.addEventListener("click", event => {
  event.stopPropagation();
  const open = !profileDropdown.classList.contains("hidden");
  profileDropdown.classList.toggle("hidden", open);
  profileMenuButton.setAttribute("aria-expanded", String(!open));
});
document.addEventListener("click", event => {
  if (!event.target.closest(".profile-menu")) {
    profileDropdown.classList.add("hidden");
    profileMenuButton.setAttribute("aria-expanded", "false");
  }
});
profileDropdown.querySelectorAll("[data-profile-action]").forEach(button => button.addEventListener("click", () => {
  profileDropdown.classList.add("hidden");
  profileMenuButton.setAttribute("aria-expanded", "false");
  const action = button.dataset.profileAction;
  if (action === "settings") document.querySelector('[data-view="settings"]').click();
  if (action === "profile") openProfileModal();
  if (action === "logout") document.getElementById("logoutButton").click();
}));
document.getElementById("logoutButton").addEventListener("click", () => {
  stopDetailMetricsPolling();
  localStorage.removeItem(sessionKey);
  topologyEventSource?.close();
  topologyEventSource = null;
  topologyEventSlug = null;
  app.classList.add("hidden");
  loginPage.classList.remove("hidden");
});

function pageHeader(title, subtitle, actionLabel, actionId) {
  const controlClass = actionId === "userAdd" ? "admin-only" : "management-control";
  return `<div class="page-heading"><div><h1>${title}</h1><p>${subtitle}</p></div>${actionLabel ? `<div class="heading-actions"><button id="${actionId}" class="primary-button ${controlClass}"><span>+</span>${actionLabel}</button></div>` : ""}</div>`;
}

function renderDatabasesPage() {
  const view = document.getElementById("databaseView");
  view.innerHTML = `${pageHeader("Database inventory", "Manage connection targets and monitoring status", "Add database", "inventoryAdd")}
    <section class="database-panel">
      <div class="panel-toolbar">
        <div class="search-wrap"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input id="inventorySearch" placeholder="Search database inventory..." /></div>
        <div class="toolbar-actions"><select id="inventoryEngineFilter" class="table-filter" aria-label="Filter database engine"><option value="">All engines</option>${[...new Set(databases.map(db => db.type))].map(type => `<option>${type}</option>`).join("")}</select></div>
      </div>
      <div class="table-wrap"><table><thead><tr><th>Database</th><th>Endpoint</th><th>Engine</th><th>Monitoring</th><th>Last check</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody id="inventoryTable"></tbody></table></div>
      <div class="panel-footer"><span id="inventoryCount">Showing ${databases.length} databases</span><div class="pagination"><button disabled>‹</button><button class="active">1</button><button disabled>›</button></div></div>
    </section>`;
  renderInventoryTable(databases);
  const canManage = ["ADMIN","DBA"].includes(currentSessionRole());
  document.getElementById("inventoryAdd").classList.toggle("hidden", !canManage);
  document.getElementById("inventoryAdd").addEventListener("click", () => openDatabaseForm());
  const applyInventoryFilters = () => {
    const q = document.getElementById("inventorySearch").value.toLowerCase();
    const engine = document.getElementById("inventoryEngineFilter").value;
    renderInventoryTable(databases.filter(db =>
      `${db.name} ${db.host} ${db.type} ${db.dbName}`.toLowerCase().includes(q) && (!engine || db.type === engine)
    ));
  };
  document.getElementById("inventorySearch").addEventListener("input", applyInventoryFilters);
  document.getElementById("inventoryEngineFilter").addEventListener("change", applyInventoryFilters);
}

function renderInventoryTable(list) {
  const tbody = document.getElementById("inventoryTable");
  if (!tbody) return;
  const canManage = ["ADMIN","DBA"].includes(currentSessionRole());
  tbody.innerHTML = list.map(db => {
    const live = liveDatabaseMetrics.get(db.id);
    const status = db.isActive === false ? "PAUSED" : live?.status || "CHECKING";
    const checkedAt = live?.checkedAt ? new Date(live.checkedAt).toLocaleString() : "Not checked yet";
    return `<tr>
      <td><div class="db-name"><button class="db-logo ${databaseAlertClass(db.id)}" data-detail="${db.id}">${dbIcons[db.type] || dbIcons.MYSQL}</button><div><strong>${db.name}</strong><small>${db.dbName}</small></div></div></td>
      <td><span class="host">${db.host}:${db.port}</span></td><td><span class="engine-badge">${db.type}</span></td>
      <td>${canManage ? `<button class="toggle ${db.isActive === false ? "" : "on"}" data-monitor="${db.id}"><span></span>${db.isActive === false ? "Paused" : "Enabled"}</button>` : db.isActive === false ? "Paused" : "Enabled"}</td><td title="${escapeTopologyText(live?.error || "")}">${checkedAt}</td>
      <td><span class="status ${status.toLowerCase()}" title="${escapeTopologyText(live?.error || "")}">${status}</span></td>
      <td><div class="row-actions ${canManage ? "" : "hidden"}"><button class="table-action" data-edit="${db.id}">Edit</button><button class="table-action danger" data-delete="${db.id}">Delete</button></div></td>
    </tr>`;
  }).join("");
  document.getElementById("inventoryCount").textContent = `Showing ${list.length} of ${databases.length} databases`;
  tbody.querySelectorAll("[data-detail]").forEach(button => button.addEventListener("click", () => openDetail(Number(button.dataset.detail))));
  tbody.querySelectorAll("[data-monitor]").forEach(button => button.addEventListener("click", () => {
    if (!["ADMIN","DBA"].includes(currentSessionRole())) {
      toast("Only administrators and DBAs can change monitoring");
      return;
    }
    const db = databases.find(item => item.id === Number(button.dataset.monitor));
    if (db) {
      db.isActive = db.isActive === false;
      saveApplicationState();
      renderDatabasesPage();
      toast(db.isActive ? "Monitoring resumed" : "Monitoring paused");
    }
  }));
  tbody.querySelectorAll("[data-edit]").forEach(button => button.addEventListener("click", () => openDatabaseForm(databases.find(db => db.id === Number(button.dataset.edit)))));
  tbody.querySelectorAll("[data-delete]").forEach(button => button.addEventListener("click", () => {
    const db = databases.find(item => item.id === Number(button.dataset.delete));
    if (db && confirm(`Delete ${db.name}?`)) {
      databases = databases.filter(item => item.id !== db.id);
      recordAudit("DELETE_DATABASE", db.name, "Database removed from inventory", "warning");
      renderDatabaseTable();
      renderDatabasesPage();
      toast("Database removed");
    }
  }));
}

function renderUsersPage() {
  const view = document.getElementById("databaseView");
  view.innerHTML = `${pageHeader("User management", "Accounts and role-based access control", "Add user", "userAdd")}
    <section class="database-panel">
      <div class="panel-toolbar"><div class="search-wrap"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input id="userSearch" placeholder="Search users..." /></div><div class="toolbar-actions"><select id="userRoleFilter" class="table-filter" aria-label="Filter user role"><option value="">All roles</option><option>ADMIN</option><option>DBA</option><option>VIEWER</option></select></div></div>
      <div class="table-wrap"><table><thead><tr><th>User</th><th>Email</th><th>Role</th><th>Status</th><th>Last login</th><th>Actions</th></tr></thead><tbody id="userTable"></tbody></table></div>
      <div class="panel-footer"><span id="userCount">Showing ${users.length} users</span><div class="pagination"><button disabled>‹</button><button class="active">1</button><button disabled>›</button></div></div>
    </section>`;
  renderUserTable(users);
  document.getElementById("userAdd").classList.toggle("hidden", currentSessionRole() !== "ADMIN");
  document.getElementById("userAdd").addEventListener("click", () => openUserForm());
  const applyUserFilters = () => {
    const q = document.getElementById("userSearch").value.toLowerCase();
    const role = document.getElementById("userRoleFilter").value;
    renderUserTable(users.filter(user =>
      `${user.name} ${user.email} ${user.role}`.toLowerCase().includes(q) && (!role || user.role === role)
    ));
  };
  document.getElementById("userSearch").addEventListener("input", applyUserFilters);
  document.getElementById("userRoleFilter").addEventListener("change", applyUserFilters);
}

function renderUserTable(list) {
  const tbody = document.getElementById("userTable");
  if (!tbody) return;
  tbody.innerHTML = list.map(user => `<tr>
    <td><div class="db-name"><div class="avatar small">${user.name.split(" ").map(word => word[0]).join("")}</div><div><strong>${user.name}</strong><small>${user.role === "ADMIN" ? "Administrator" : user.role + " account"}</small></div></div></td>
    <td>${user.email}</td><td><span class="role-badge ${user.role.toLowerCase()}">${user.role}</span></td>
    <td><span class="status ${user.status === "Active" ? "up" : "down"}">${user.status}</span></td><td>${user.lastLogin}</td>
    <td><div class="row-actions"><button class="table-action" data-user-edit="${user.id}">Edit</button><button class="table-action danger" data-user-delete="${user.id}">Delete</button></div></td>
  </tr>`).join("");
  document.getElementById("userCount").textContent = `Showing ${list.length} of ${users.length} users`;
  tbody.querySelectorAll("[data-user-edit]").forEach(button => button.addEventListener("click", () => openUserForm(users.find(user => user.id === Number(button.dataset.userEdit)))));
  tbody.querySelectorAll("[data-user-delete]").forEach(button => button.addEventListener("click", () => {
    const user = users.find(item => item.id === Number(button.dataset.userDelete));
    if (user && confirm(`Delete ${user.name}?`)) {
      users = users.filter(item => item.id !== user.id);
      recordAudit("DELETE_USER", user.email, "Application account deleted", "warning");
      renderUsersPage();
      toast("User deleted");
    }
  }));
}

function recordAudit(action, target, detail, level = "info", actorOverride = null) {
  const session = JSON.parse(localStorage.getItem(sessionKey) || "{}");
  const user = users.find(item => item.username === session.username || item.email === session.username);
  auditLogs.unshift({
    at:new Date().toLocaleString(),
    actor:actorOverride || user?.name || "System",
    action,
    target,
    detail,
    level
  });
  auditLogs = auditLogs.slice(0, 100);
  saveApplicationState();
  if (currentNavView === "audit") renderAuditPage();
}

function renderAuditPage() {
  const view = document.getElementById("databaseView");
  view.innerHTML = `${pageHeader("Audit logs", "Administrative activity history · credentials are never included", "", "")}
    <section class="database-panel">
      <div class="panel-toolbar"><div class="search-wrap"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input id="auditSearch" placeholder="Search actor, action, or target..." /></div><select id="auditActionFilter" class="table-filter"><option value="">All actions</option>${[...new Set(auditLogs.map(log => log.action))].map(action => `<option>${action}</option>`).join("")}</select></div>
      <div class="table-wrap"><table><thead><tr><th>Time</th><th>User</th><th>Action</th><th>Target</th><th>Details</th></tr></thead><tbody id="auditTable"></tbody></table></div>
      <div class="panel-footer"><span id="auditCount">${auditLogs.length} events · latest first</span><span class="audit-note">Sensitive credentials are excluded from metadata</span></div>
    </section>`;
  const applyAuditFilters = () => {
    const query = document.getElementById("auditSearch").value.toLowerCase();
    const action = document.getElementById("auditActionFilter").value;
    renderAuditTable(auditLogs.filter(log =>
      (!query || `${log.actor} ${log.action} ${log.target} ${log.detail}`.toLowerCase().includes(query)) &&
      (!action || log.action === action)
    ));
  };
  renderAuditTable(auditLogs);
  document.getElementById("auditSearch").addEventListener("input", applyAuditFilters);
  document.getElementById("auditActionFilter").addEventListener("change", applyAuditFilters);
}

function renderAuditTable(logs) {
  const tbody = document.getElementById("auditTable");
  if (!tbody) return;
  tbody.innerHTML = logs.map(log => `<tr><td>${log.at}</td><td>${log.actor}</td><td><span class="audit-action ${log.level}">${log.action}</span></td><td>${log.target}</td><td>${log.detail}</td></tr>`).join("");
  const count = document.getElementById("auditCount");
  if (count) count.textContent = `Showing ${logs.length} of ${auditLogs.length} events · latest first`;
}

function renderAlertsPage() {
  updateAlertBadge();
  const view = document.getElementById("databaseView");
  view.innerHTML = `${pageHeader("Alerts", "Incidents, notification state, and anti-noise controls", "Add alert rule", "alertRuleAdd")}
    <section class="database-panel">
      <div class="alert-summary"><div><strong>${alerts.filter(alert => alert.state === "Firing").length}</strong><span>Firing</span></div><div><strong>${alerts.filter(alert => alert.state === "Acknowledged").length}</strong><span>Acknowledged</span></div><div><strong>${alertRules.filter(rule => rule.enabled).length}</strong><span>Enabled rules</span></div></div>
      <div class="panel-toolbar"><div class="search-wrap"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input id="alertSearch" placeholder="Search alerts..." /></div>
        <div class="toolbar-actions"><select id="severityFilter" class="table-filter"><option value="">All severities</option><option>Critical</option><option>Warning</option><option>Info</option></select><select id="alertDbTypeFilter" class="table-filter"><option value="">All engines</option>${[...new Set(databases.map(db => db.type))].map(type => `<option>${type}</option>`).join("")}</select><select id="stateFilter" class="table-filter"><option value="">All states</option><option>Firing</option><option>Acknowledged</option><option>Silenced</option><option>Resolved</option></select></div>
      </div>
      <div class="table-wrap"><table><thead><tr><th>Severity</th><th>Alert</th><th>Database</th><th>Metric</th><th>Time</th><th>State</th><th>Actions</th></tr></thead><tbody id="alertTable"></tbody></table></div>
      <div class="panel-footer"><span id="alertCount">${alerts.length} alerts</span><div class="row-actions"><button id="manageWindows" class="table-action">Maintenance windows</button><button id="manageRules" class="table-action">Manage alert rules (${alertRules.length})</button></div></div>
    </section>`;
  const applyFilters = () => {
    const q = document.getElementById("alertSearch").value.toLowerCase();
    const severity = document.getElementById("severityFilter").value;
    const engine = document.getElementById("alertDbTypeFilter").value;
    const state = document.getElementById("stateFilter").value;
    renderAlertTable(alerts.filter(alert =>
      (!q || `${alert.database} ${alert.title} ${alert.severity} ${alert.message}`.toLowerCase().includes(q)) &&
      (!severity || alert.severity === severity) &&
      (!engine || databases.find(db => db.id === alert.databaseId)?.type === engine) &&
      (!state || alert.state === state)
    ));
  };
  renderAlertTable(alerts);
  document.getElementById("alertSearch").addEventListener("input", applyFilters);
  document.getElementById("severityFilter").addEventListener("change", applyFilters);
  document.getElementById("alertDbTypeFilter").addEventListener("change", applyFilters);
  document.getElementById("stateFilter").addEventListener("change", applyFilters);
  document.getElementById("alertRuleAdd").addEventListener("click", () => openAlertRuleForm());
  document.getElementById("manageRules").addEventListener("click", () => renderAlertRulesPage());
  document.getElementById("manageWindows").addEventListener("click", () => renderMaintenancePage());
}

function renderAlertTable(list) {
  const tbody = document.getElementById("alertTable");
  if (!tbody) return;
  tbody.innerHTML = list.map(alert => `<tr>
    <td><span class="severity ${alert.severity.toLowerCase()}">${alert.severity}</span></td>
    <td><div class="alert-copy"><strong>${alert.title}</strong><small>${alert.message}</small></div></td>
    <td><button class="link-button" data-alert-detail="${alert.databaseId}">${alert.database}</button></td>
    <td><span class="engine-badge">${alert.metric}</span><small class="metric-reading">${alert.value || ""}</small></td><td>${alert.time}</td>
    <td><span class="state-badge ${alert.state.toLowerCase()}">${alert.state}</span>${alert.silenceUntil ? `<small class="metric-reading">until ${alert.silenceUntil}</small>` : ""}</td>
    <td><div class="row-actions">${alert.state === "Firing" ? `<button class="table-action" data-ack="${alert.id}">Acknowledge</button><select class="silence-select" data-silence="${alert.id}" aria-label="Silence duration"><option value="">Silence…</option><option value="15">15 min</option><option value="60">1 hour</option><option value="1440">24 hours</option></select>` : ""}<button class="table-action" data-alert-detail="${alert.databaseId}">Details</button></div></td>
  </tr>`).join("");
  const count = document.getElementById("alertCount");
  if (count) count.textContent = `Showing ${list.length} of ${alerts.length} alerts`;
  tbody.querySelectorAll("[data-ack]").forEach(button => button.addEventListener("click", () => {
    const alert = alerts.find(item => item.id === Number(button.dataset.ack));
    if (alert) {
      alert.state = "Acknowledged";
      alert.ackBy = "Harys";
      alert.ackAt = new Date().toISOString();
      recordAudit("ACKNOWLEDGE_ALERT", alert.database, alert.title, "warning");
      updateAlertBadge();
      refreshAlertDatabaseIndicators();
      renderAlertsPage();
      toast("Alert acknowledged");
    }
  }));
  tbody.querySelectorAll("[data-silence]").forEach(select => select.addEventListener("change", () => {
    if (!select.value) return;
    const alert = alerts.find(item => item.id === Number(select.dataset.silence));
    if (alert) {
      const minutes = Number(select.value);
      const affectedAlerts = alerts.filter(item => item.databaseId === alert.databaseId && item.state === "Firing");
      const silenceUntil = new Date(Date.now() + minutes * 60000).toLocaleTimeString([], { hour:"2-digit", minute:"2-digit" });
      affectedAlerts.forEach(item => { item.state = "Silenced"; item.silenceUntil = silenceUntil; });
      saveApplicationState();
      updateAlertBadge();
      refreshAlertDatabaseIndicators();
      renderAlertsPage();
      toast(`Alert silenced for ${minutes === 1440 ? "24 hours" : minutes === 60 ? "1 hour" : "15 minutes"}`);
      window.setTimeout(() => {
        affectedAlerts.forEach(item => {
          if (item.state === "Silenced") { item.state = "Firing"; item.silenceUntil = null; }
        });
        saveApplicationState();
        updateAlertBadge();
        refreshAlertDatabaseIndicators();
        if (!document.getElementById("databaseView").classList.contains("hidden") && document.getElementById("pageTitle").textContent === "Alerts") renderAlertsPage();
      }, minutes * 60000);
    }
  }));
  tbody.querySelectorAll("[data-alert-detail]").forEach(button => button.addEventListener("click", () => {
    const db = databases.find(item => item.id === Number(button.dataset.alertDetail));
    if (db) renderDetailPage(db);
  }));
}

function updateAlertBadge() {
  const badge = document.getElementById("alertBadge");
  if (!badge) return;
  const count = alerts.filter(alert => alert.state === "Firing").length;
  const metric = document.getElementById("activeAlertValue");
  if (metric) metric.textContent = String(count);
  badge.textContent = count > 9 ? "9+" : String(count);
  badge.classList.toggle("hidden", count === 0);
  const navBadge = document.querySelector('[data-view="alerts"] i');
  if (navBadge) {
    navBadge.textContent = String(count);
    navBadge.classList.toggle("hidden", count === 0);
  }
}

function renderAlertRulesPage() {
  const view = document.getElementById("databaseView");
  view.innerHTML = `${pageHeader("Alert rules", "Thresholds, recovery hysteresis, and notification cooldowns", "Add rule", "ruleAdd")}
    <section class="database-panel">
      <div class="panel-toolbar"><strong>Evaluator rules</strong><button id="backToAlerts" class="table-action">← Back to alerts</button></div>
      <div class="table-wrap"><table><thead><tr><th>Rule</th><th>Scope</th><th>Metric</th><th>Condition</th><th>Recovery</th><th>Duration</th><th>Cooldown</th><th>Severity</th><th>Enabled</th><th>Actions</th></tr></thead><tbody id="rulesTable"></tbody></table></div>
      <div class="panel-footer"><span>${alertRules.length} configured rules · state/cooldown tracking shown as demo data</span></div>
    </section>`;
  renderAlertRulesTable();
  document.getElementById("ruleAdd").addEventListener("click", () => openAlertRuleForm());
  document.getElementById("backToAlerts").addEventListener("click", renderAlertsPage);
}

function renderAlertRulesTable() {
  const tbody = document.getElementById("rulesTable");
  if (!tbody) return;
  tbody.innerHTML = alertRules.map(rule => `<tr>
    <td><strong>${rule.name}</strong></td><td>${databases.find(db => db.id === Number(rule.databaseId))?.name || "All databases"}</td><td><span class="engine-badge">${rule.metric}</span></td>
    <td>${rule.operator} ${rule.threshold}</td><td>${rule.recovery}</td>
    <td>${rule.duration}s</td><td>${rule.cooldown}s</td>
    <td><span class="severity ${rule.severity.toLowerCase()}">${rule.severity}</span></td>
    <td><button class="rule-toggle ${rule.enabled ? "enabled" : ""}" data-rule-toggle="${rule.id}" aria-label="Toggle ${rule.name}">${rule.enabled ? "Enabled" : "Disabled"}</button></td>
    <td><div class="row-actions"><button class="table-action" data-rule-edit="${rule.id}">Edit</button><button class="table-action danger" data-rule-delete="${rule.id}">Delete</button></div></td>
  </tr>`).join("");
  tbody.querySelectorAll("[data-rule-toggle]").forEach(button => button.addEventListener("click", () => {
    const rule = alertRules.find(item => item.id === Number(button.dataset.ruleToggle));
    if (rule) {
      rule.enabled = !rule.enabled;
      recordAudit("TOGGLE_ALERT_RULE", rule.name, rule.enabled ? "Rule enabled" : "Rule disabled");
    }
    renderAlertRulesTable();
  }));
  tbody.querySelectorAll("[data-rule-edit]").forEach(button => button.addEventListener("click", () => openAlertRuleForm(alertRules.find(item => item.id === Number(button.dataset.ruleEdit)))));
  tbody.querySelectorAll("[data-rule-delete]").forEach(button => button.addEventListener("click", () => {
    if (confirm("Delete this alert rule?")) {
      const rule = alertRules.find(item => item.id === Number(button.dataset.ruleDelete));
      alertRules = alertRules.filter(item => item.id !== Number(button.dataset.ruleDelete));
      if (rule) recordAudit("DELETE_ALERT_RULE", rule.name, "Alert rule deleted", "warning");
      renderAlertRulesTable();
      toast("Alert rule deleted");
    }
  }));
}

function renderMaintenancePage() {
  const view = document.getElementById("databaseView");
  view.innerHTML = `${pageHeader("Maintenance windows", "Mute alert notifications during planned database work", "Schedule maintenance", "maintenanceAdd")}
    <section class="database-panel">
      <div class="panel-toolbar"><strong>Planned maintenance</strong><button id="maintenanceBack" class="table-action">← Back to alerts</button></div>
      <div class="table-wrap"><table><thead><tr><th>Database</th><th>Reason</th><th>Starts</th><th>Ends</th><th>Status</th><th>Actions</th></tr></thead><tbody id="maintenanceTable"></tbody></table></div>
      <div class="panel-footer"><span>${maintenanceWindows.length} scheduled windows · alert evaluation is demo-only</span></div>
    </section>`;
  renderMaintenanceTable();
  document.getElementById("maintenanceAdd").addEventListener("click", () => openMaintenanceForm());
  document.getElementById("maintenanceBack").addEventListener("click", renderAlertsPage);
}

function renderMaintenanceTable() {
  const tbody = document.getElementById("maintenanceTable");
  if (!tbody) return;
  tbody.innerHTML = maintenanceWindows.map(windowItem => {
    const db = databases.find(item => item.id === windowItem.databaseId);
    return `<tr><td>${db?.name || "All databases"}</td><td>${windowItem.reason}</td><td>${new Date(windowItem.startsAt).toLocaleString()}</td><td>${new Date(windowItem.endsAt).toLocaleString()}</td><td><span class="state-badge acknowledged">Scheduled</span></td><td><button class="table-action danger" data-window-delete="${windowItem.id}">Cancel</button></td></tr>`;
  }).join("");
  tbody.querySelectorAll("[data-window-delete]").forEach(button => button.addEventListener("click", () => {
    const windowItem = maintenanceWindows.find(item => item.id === Number(button.dataset.windowDelete));
    maintenanceWindows = maintenanceWindows.filter(item => item.id !== Number(button.dataset.windowDelete));
    if (windowItem) recordAudit("CANCEL_MAINTENANCE", windowItem.reason, "Maintenance window cancelled", "warning");
    renderMaintenanceTable();
    toast("Maintenance window cancelled");
  }));
}

function openMaintenanceForm() {
  const defaultStart = new Date(Date.now() + 3600000);
  const defaultEnd = new Date(defaultStart.getTime() + 3600000);
  const toLocal = date => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,16);
  modal.innerHTML = `
    <div class="modal-header"><div><h2>Schedule maintenance</h2></div><button class="modal-close">×</button></div>
    <div class="form-body">
      <div class="form-field full"><label>Database</label><select id="maintenanceDb"><option value="">All databases</option>${databases.map(db => `<option value="${db.id}">${db.name}</option>`).join("")}</select></div>
      <div class="form-field full"><label>Reason</label><input id="maintenanceReason" placeholder="Planned patching or maintenance"></div>
      <div class="form-field"><label>Starts at</label><input id="maintenanceStart" type="datetime-local" value="${toLocal(defaultStart)}"></div>
      <div class="form-field"><label>Ends at</label><input id="maintenanceEnd" type="datetime-local" value="${toLocal(defaultEnd)}"></div>
    </div>
    <div class="modal-footer"><button class="cancel">Cancel</button><button class="save">Schedule window</button></div>`;
  backdrop.classList.remove("hidden");
  modal.querySelector(".modal-close").addEventListener("click", closeModal);
  modal.querySelector(".cancel").addEventListener("click", closeModal);
  modal.querySelector(".save").addEventListener("click", () => {
    const startsAt = modal.querySelector("#maintenanceStart").value;
    const endsAt = modal.querySelector("#maintenanceEnd").value;
    const reason = modal.querySelector("#maintenanceReason").value.trim();
    if (!reason) { toast("Maintenance reason is required"); return; }
    if (!startsAt || !endsAt || new Date(endsAt) <= new Date(startsAt)) { toast("End time must be later than start time"); return; }
    maintenanceWindows.unshift({ id:Date.now(), databaseId:Number(modal.querySelector("#maintenanceDb").value) || null, reason, startsAt, endsAt });
    recordAudit("SCHEDULE_MAINTENANCE", reason, "Alert mute window scheduled", "warning");
    closeModal();
    renderMaintenancePage();
    toast("Maintenance window scheduled (demo only)");
  });
}

function openAlertRuleForm(rule = null) {
  const isEdit = Boolean(rule);
  modal.innerHTML = `
    <div class="modal-header"><div><h2>${isEdit ? "Edit alert rule" : "Create alert rule"}</h2></div><button class="modal-close">×</button></div>
    <div class="form-body">
      <div class="form-field full"><label>Rule name</label><input id="ruleName" value="${rule?.name || ""}" placeholder="High CPU utilization"></div>
      <div class="form-field full"><label>Database scope</label><select id="ruleDatabase"><option value="">All databases</option>${databases.map(db => `<option value="${db.id}" ${Number(rule?.databaseId) === db.id ? "selected" : ""}>${db.name} (${db.type})</option>`).join("")}</select></div>
      <div class="form-field"><label>Metric</label><select id="ruleMetric">${["cpu_pct","mem_pct","disk_pct","active_locks","slow_query_count","db_down","tps_drop"].map(metric => `<option ${rule?.metric === metric ? "selected" : ""}>${metric}</option>`).join("")}</select></div>
      <div class="form-field"><label>Severity</label><select id="ruleSeverity">${["Warning","Critical"].map(severity => `<option ${rule?.severity === severity ? "selected" : ""}>${severity}</option>`).join("")}</select></div>
      <div class="form-field"><label>Operator</label><select id="ruleOperator">${[">",">=","<","<=","=="].map(operator => `<option ${rule?.operator === operator ? "selected" : ""}>${operator}</option>`).join("")}</select></div>
      <div class="form-field"><label>Threshold</label><input id="ruleThreshold" value="${rule?.threshold ?? 85}" type="number"></div>
      <div class="form-field"><label>Recovery threshold</label><input id="ruleRecovery" value="${rule?.recovery ?? 75}" type="number"><small>Hysteresis prevents alert flapping</small></div>
      <div class="form-field"><label>Must breach for (seconds)</label><input id="ruleDuration" value="${rule?.duration ?? 180}" type="number" min="0"></div>
      <div class="form-field"><label>Notification cooldown (seconds)</label><input id="ruleCooldown" value="${rule?.cooldown ?? 900}" type="number" min="0"></div>
      <label class="check-row full"><input id="ruleEnabled" type="checkbox" ${rule?.enabled === false ? "" : "checked"}><span><strong>Enable rule</strong><small>Evaluate on incoming metric snapshots</small></span></label>
      <div class="form-field full"><label>Notification channels</label><div class="channel-options">${["email","slack","telegram","webhook"].map(channel => `<label><input type="checkbox" name="ruleChannel" value="${channel}" ${rule?.channels?.includes(channel) ? "checked" : ""}><span>${channel}</span></label>`).join("")}</div></div>
    </div>
    <div class="modal-footer"><button class="cancel">Cancel</button><button class="save">${isEdit ? "Save rule" : "Create rule"}</button></div>`;
  backdrop.classList.remove("hidden");
  modal.querySelector(".modal-close").addEventListener("click", closeModal);
  modal.querySelector(".cancel").addEventListener("click", closeModal);
  const metricSelect = modal.querySelector("#ruleMetric");
  const thresholdInput = modal.querySelector("#ruleThreshold");
  const recoveryInput = modal.querySelector("#ruleRecovery");
  function updateRuleMetricFields() {
    const isDownMetric = metricSelect.value === "db_down";
    thresholdInput.type = isDownMetric ? "text" : "number";
    recoveryInput.type = isDownMetric ? "text" : "number";
    if (isDownMetric) {
      thresholdInput.value = "DOWN";
      recoveryInput.value = "UP";
      modal.querySelector("#ruleOperator").value = "==";
    } else if (thresholdInput.value === "DOWN" || thresholdInput.value === "UP") {
      thresholdInput.value = "85";
      recoveryInput.value = "75";
      modal.querySelector("#ruleOperator").value = ">";
    }
  }
  metricSelect.addEventListener("change", updateRuleMetricFields);
  updateRuleMetricFields();
  modal.querySelector(".save").addEventListener("click", () => {
    const name = modal.querySelector("#ruleName").value.trim();
    const duration = Number(modal.querySelector("#ruleDuration").value);
    const cooldown = Number(modal.querySelector("#ruleCooldown").value);
    if (!name) { toast("Rule name is required"); return; }
    if (!Number.isFinite(duration) || duration < 0 || !Number.isFinite(cooldown) || cooldown < 0) { toast("Duration and cooldown must be zero or more"); return; }
    if (metricSelect.value !== "db_down") {
      const threshold = Number(thresholdInput.value);
      const recovery = Number(recoveryInput.value);
      const operator = modal.querySelector("#ruleOperator").value;
      if (!Number.isFinite(threshold) || !Number.isFinite(recovery)) { toast("Threshold and recovery must be numeric"); return; }
      if ((operator === ">" || operator === ">=") && recovery >= threshold) { toast("Recovery threshold must be below the firing threshold"); return; }
      if ((operator === "<" || operator === "<=") && recovery <= threshold) { toast("Recovery threshold must be above the firing threshold"); return; }
    }
    const data = {
      name, metric:modal.querySelector("#ruleMetric").value, severity:modal.querySelector("#ruleSeverity").value,
      operator:modal.querySelector("#ruleOperator").value, threshold:modal.querySelector("#ruleThreshold").value,
      recovery:modal.querySelector("#ruleRecovery").value, duration, cooldown, enabled:modal.querySelector("#ruleEnabled").checked,
      channels:[...modal.querySelectorAll('input[name="ruleChannel"]:checked')].map(input => input.value),
      databaseId:Number(modal.querySelector("#ruleDatabase").value) || null
    };
    if (isEdit) Object.assign(rule, data);
    else alertRules.unshift({ id:Date.now(), ...data });
    recordAudit(isEdit ? "UPDATE_ALERT_RULE" : "CREATE_ALERT_RULE", name, "Alert rule configuration saved");
    closeModal();
    renderAlertRulesPage();
    toast(isEdit ? "Alert rule updated" : "Alert rule created");
  });
}

function renderSettingsPage() {
  const view = document.getElementById("databaseView");
  const collector = appSettings.collector;
  const notifications = appSettings.notifications;
  view.innerHTML = `${pageHeader("System settings", "Configure collection, retention, and notifications", "", "")}
    <section class="settings-grid">
      <form class="settings-card" id="collectorSettings">
        <h2>Collector configuration</h2>
        <div class="form-field"><label>Poll interval</label><select id="collectorPoll"><option ${collector.pollInterval === "60 seconds" ? "selected" : ""}>60 seconds</option><option ${collector.pollInterval === "30 seconds" ? "selected" : ""}>30 seconds</option><option ${collector.pollInterval === "5 minutes" ? "selected" : ""}>5 minutes</option></select></div>
        <div class="form-field"><label>Connection timeout</label><input id="collectorConnectionTimeout" type="number" value="${collector.connectionTimeout}"><small>Milliseconds</small></div>
        <div class="form-field"><label>Query timeout</label><input id="collectorQueryTimeout" type="number" value="${collector.queryTimeout}"><small>Milliseconds</small></div>
        <div class="form-field"><label>Raw metric retention</label><input id="collectorRetention" type="number" value="${collector.rawMetricRetention}"><small>Days · older metrics are downsampled</small></div>
        <div class="form-field"><label>Historical rollup</label><select id="collectorRollup"><option ${collector.historicalRollup === "1m → 5m → 1h → 1d" ? "selected" : ""}>1m → 5m → 1h → 1d</option><option ${collector.historicalRollup === "Keep raw metrics only" ? "selected" : ""}>Keep raw metrics only</option></select></div>
        <button type="submit" class="primary-button">Save collector settings</button>
      </form>
      <form class="settings-card" id="notificationSettings">
        <h2>Notifications</h2>
        <label class="check-row"><input id="notifyEmail" type="checkbox" ${notifications.email ? "checked" : ""}><span><strong>Email alerts</strong><small>Send alerts to administrators</small></span></label>
        <label class="check-row"><input id="notifySlack" type="checkbox" ${notifications.slack ? "checked" : ""}><span><strong>Slack notifications</strong><small>Post critical alerts to #database-alerts</small></span></label>
        <label class="check-row"><input id="notifyTelegram" type="checkbox" ${notifications.telegram ? "checked" : ""}><span><strong>Telegram</strong><small>Send notifications to a bot chat</small></span></label>
        <label class="check-row"><input id="notifyWebhook" type="checkbox" ${notifications.webhook ? "checked" : ""}><span><strong>Webhook</strong><small>Deliver alert events to an HTTPS endpoint</small></span></label>
        <div class="form-field"><label>Webhook URL</label><input id="notifyWebhookUrl" type="url" value="${notifications.webhookUrl}" placeholder="https://example.com/alerts"></div>
        <div class="form-field"><label>Retry policy</label><select id="notifyRetryPolicy"><option ${notifications.retryPolicy === "Exponential backoff · 5 attempts" ? "selected" : ""}>Exponential backoff · 5 attempts</option><option ${notifications.retryPolicy === "3 attempts" ? "selected" : ""}>3 attempts</option></select></div>
        <button type="submit" class="primary-button">Save notification settings</button>
      </form>
    </section>`;
  document.getElementById("collectorSettings").addEventListener("submit", event => {
    event.preventDefault();
    appSettings.collector = {
      pollInterval:document.getElementById("collectorPoll").value,
      connectionTimeout:Number(document.getElementById("collectorConnectionTimeout").value),
      queryTimeout:Number(document.getElementById("collectorQueryTimeout").value),
      rawMetricRetention:Number(document.getElementById("collectorRetention").value),
      historicalRollup:document.getElementById("collectorRollup").value
    };
    recordAudit("UPDATE_SETTINGS", "Collector", "Collection and retention settings updated");
    toast("Collector settings saved");
  });
  document.getElementById("notificationSettings").addEventListener("submit", event => {
    event.preventDefault();
    appSettings.notifications = {
      email:document.getElementById("notifyEmail").checked,
      slack:document.getElementById("notifySlack").checked,
      telegram:document.getElementById("notifyTelegram").checked,
      webhook:document.getElementById("notifyWebhook").checked,
      webhookUrl:document.getElementById("notifyWebhookUrl").value.trim(),
      retryPolicy:document.getElementById("notifyRetryPolicy").value
    };
    recordAudit("UPDATE_SETTINGS", "Notifications", "Notification preferences updated");
    toast("Notification settings saved (no external delivery configured)");
  });
}

const backdrop = document.getElementById("modalBackdrop");
const modal = document.getElementById("databaseModal");
function closeModal() { backdrop.classList.add("hidden"); }
backdrop.addEventListener("click", event => { if (event.target === backdrop) closeModal(); });
window.addEventListener("popstate", () => {
  const topologyRoute = window.location.pathname.match(/^\/topology\/([a-z0-9-]+)$/);
  if (topologyRoute && !app.classList.contains("hidden")) {
    topologyState.selectedSlug = topologyRoute[1];
    currentNavView = "topology";
    document.getElementById("dashboardView").classList.add("hidden");
    document.getElementById("databaseView").classList.add("hidden");
    document.getElementById("detailView").classList.add("hidden");
    document.getElementById("topologyView").classList.remove("hidden");
    document.getElementById("pageTitle").textContent = "Topology";
    document.querySelectorAll(".nav-item[data-view]").forEach(item => item.classList.toggle("active", item.dataset.view === "topology"));
    renderTopologyPage();
    return;
  }
  const route = window.location.pathname.match(/^\/databases\/(\d+)\/metrics$/);
  const routeDb = route && databases.find(item => item.id === Number(route[1]));
  if (routeDb && !app.classList.contains("hidden")) {
    const params = new URLSearchParams(window.location.search);
    const range = params.get("range");
    if (range && ["1m","15m","1h","24h","7d","30d","90d"].includes(range)) selectedMetricRange = range;
    else if (params.has("from") && params.has("to")) selectedMetricRange = "custom";
    renderDetailPage(routeDb, false);
    return;
  }
  const detailView = document.getElementById("detailView");
  if (!detailView.classList.contains("hidden")) {
    stopDetailMetricsPolling();
    detailView.classList.add("hidden");
    if (detailReturnView === "dashboard") document.getElementById("dashboardView").classList.remove("hidden");
    else if (detailReturnView === "topology") {
      document.getElementById("topologyView").classList.remove("hidden");
      document.getElementById("pageTitle").textContent = "Topology";
      renderTopologyPage();
    }
    else {
      document.getElementById("databaseView").classList.remove("hidden");
      if (detailReturnView === "databases") renderDatabasesPage();
      if (detailReturnView === "alerts") renderAlertsPage();
    }
    document.querySelectorAll(".nav-item[data-view]").forEach(item => item.classList.toggle("active", item.dataset.view === detailReturnView));
    currentNavView = detailReturnView;
    return;
  }
  if (currentNavView === "topology") {
    document.getElementById("topologyView").classList.add("hidden");
    document.getElementById("dashboardView").classList.remove("hidden");
    document.getElementById("pageTitle").textContent = "Overview";
    document.querySelectorAll(".nav-item[data-view]").forEach(item => item.classList.toggle("active", item.dataset.view === "dashboard"));
    currentNavView = "dashboard";
    applyDashboardFilters();
  }
});

function openProfileModal() {
  const session = JSON.parse(localStorage.getItem(sessionKey) || "{}");
  const user = users.find(item => item.username === session.username || item.email === session.username) || users[0];
  modal.innerHTML = `
    <div class="modal-header"><div><h2>My profile</h2></div><button class="modal-close">×</button></div>
    <div class="form-body">
      <div class="form-field full"><label>Full name</label><input value="${user.name}" readonly></div>
      <div class="form-field"><label>Username</label><input value="${user.username || ""}" readonly></div>
      <div class="form-field"><label>Role</label><input value="${user.role}" readonly></div>
      <div class="form-field full"><label>Email</label><input value="${user.email}" readonly></div>
    </div>
    <div class="modal-footer"><button class="save">Close</button></div>`;
  backdrop.classList.remove("hidden");
  modal.querySelector(".modal-close").addEventListener("click", closeModal);
  modal.querySelector(".save").addEventListener("click", closeModal);
}

function openDetail(id) {
  const db = databases.find(item => item.id === id);
  if (!db) return;
  modal.innerHTML = `
    <div class="modal-header"><div>${dbIcons[db.type] || dbIcons.MYSQL}<h2>${db.name}</h2></div><button class="modal-close">×</button></div>
    <div class="detail-grid">
      <div class="detail-stat"><span>CPU usage</span><strong>${db.status === "DOWN" ? "0" : "38"}%</strong></div>
      <div class="detail-stat"><span>Memory</span><strong>${db.status === "DOWN" ? "0" : "62"}%</strong></div>
      <div class="detail-stat"><span>Disk usage</span><strong>${db.status === "DOWN" ? "0" : "71"}%</strong></div>
      <div class="detail-stat"><span>Active conns</span><strong>${db.connections}</strong></div>
      <div class="detail-stat"><span>Slow queries</span><strong>${db.status === "DOWN" ? "0" : "12"}</strong></div>
      <div class="detail-stat"><span>Locking</span><strong>${db.status === "DOWN" ? "0" : "2"}</strong></div>
      <div class="detail-stat"><span>QPS</span><strong>${db.tps}</strong></div>
      <div class="detail-stat"><span>Last seen</span><strong class="last-seen">${db.status === "DOWN" ? "Unavailable" : "Just now"}</strong></div>
    </div>
    <div class="detail-chart"><svg viewBox="0 0 500 130" preserveAspectRatio="none"><defs><linearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#55a282" stop-opacity=".25"/><stop offset="1" stop-color="#55a282" stop-opacity="0"/></linearGradient></defs><path d="M0 102 C35 94,55 98,82 82 S135 88,160 65 S210 74,238 52 S285 58,310 39 S365 48,390 28 S445 36,500 18 L500 130 L0 130Z" fill="url(#chartFill)"/><path d="M0 102 C35 94,55 98,82 82 S135 88,160 65 S210 74,238 52 S285 58,310 39 S365 48,390 28 S445 36,500 18" fill="none" stroke="#43866a" stroke-width="2"/></svg></div>
    <div class="modal-footer"><button class="cancel">Edit database</button><button class="save">Open more detail →</button></div>`;
  backdrop.classList.remove("hidden");
  modal.querySelector(".modal-close").addEventListener("click", closeModal);
  modal.querySelector(".cancel").classList.toggle("hidden", !["ADMIN","DBA"].includes(currentSessionRole()));
  modal.querySelector(".cancel").addEventListener("click", () => openDatabaseForm(db));
  modal.querySelector(".save").addEventListener("click", () => { closeModal(); renderDetailPage(db); });
}

function renderDetailPage(db, navigate = true) {
  stopDetailMetricsPolling();
  detailReturnView = currentNavView;
  if (navigate) history.pushState({ detailId:db.id }, "", `/databases/${db.id}/metrics?range=1h`);
  document.getElementById("dashboardView").classList.add("hidden");
  document.getElementById("databaseView").classList.add("hidden");
  document.getElementById("topologyView").classList.add("hidden");
  const view = document.getElementById("detailView");
  view.classList.remove("hidden");
  document.getElementById("pageTitle").textContent = db.name;
  const metricRangeLabel = selectedMetricRange === "custom" ? "Custom date range" : `Last ${selectedMetricRange}`;
  view.innerHTML = `
    <div class="detail-heading">
      <button class="back-button" id="detailBack">← Back</button>
      <div class="detail-title"><div class="db-logo">${dbIcons[db.type] || dbIcons.MYSQL}</div><div><h1>${db.name}</h1><p>${db.host}:${db.port} · ${db.type} · ${db.dbName}</p></div></div>
      <button class="primary-button" id="detailEdit">Edit database</button>
    </div>
    <div class="detail-toolbar">
      <div class="range-tabs">${["1m","15m","1h","24h","7d","30d","90d"].map(range => `<button class="${selectedMetricRange === range ? "active" : ""}" data-range="${range}">${range}</button>`).join("")}<button data-range="custom" class="${selectedMetricRange === "custom" ? "active" : ""}">Custom</button></div>
      <button class="filter-button" id="detailRefresh">↻ Refresh</button>
    </div>
    <div class="custom-range-bar ${selectedMetricRange === "custom" ? "" : "hidden"}" id="customRangeBar"><label>From <input id="rangeFrom" type="datetime-local"></label><label>To <input id="rangeTo" type="datetime-local"></label><button id="applyCustomRange" class="primary-button">Apply range</button></div>
    <section class="detail-metrics">
      <article><span>FerroDB host CPU</span><strong id="detailCpuValue">—</strong><small>Live host measurement</small></article>
      <article><span>FerroDB host memory</span><strong id="detailMemoryValue">—</strong><small>Live host measurement</small></article>
      <article><span>App PostgreSQL sessions</span><strong id="detailSessionsValue">—</strong><small>Current sessions</small></article>
      <article><span>App PostgreSQL transactions/s</span><strong id="detailTpsValue">—</strong><small>Measured from PostgreSQL counters</small></article>
    </section>
    <section class="detail-charts">
      <article class="detail-chart-card"><div class="chart-card-heading"><div><strong>CPU & memory</strong><small>FerroDB host resource utilization</small></div><span class="live-label"><i></i>Live</span></div><div id="hostMetricChart" class="detail-chart-content"><span class="metric-chart-empty">Waiting for live host metrics…</span></div></article>
      <article class="detail-chart-card"><div class="chart-card-heading"><div><strong>Transactions & queries</strong><small>App PostgreSQL throughput · transactions/s and rows/s</small></div><span class="live-label"><i></i>Live</span></div><div id="databaseMetricChart" class="detail-chart-content"><span class="metric-chart-empty">Waiting for PostgreSQL metrics…</span></div></article>
    </section>
    ${db.type === "ORACLE" ? `<section class="oracle-observability">
      <article class="database-panel"><div class="panel-toolbar"><strong>Oracle instance health</strong><span class="status ${db.status.toLowerCase()}">${db.status}</span></div><div class="oracle-health-grid">
        <div><small>Version</small><strong>19c Enterprise</strong></div><div><small>Database role</small><strong>PRIMARY</strong></div><div><small>Uptime</small><strong>24d 08h</strong></div>
        <div><small>Active / inactive sessions</small><strong>85 / 42</strong></div><div><small>SGA allocated</small><strong>6.2 GB</strong></div><div><small>PGA in use</small><strong>1.4 GB</strong></div>
        <div><small>Buffer cache hit</small><strong>98.7%</strong></div><div><small>Data Guard transport lag</small><strong>0 sec</strong></div><div><small>Data Guard apply lag</small><strong>0 sec</strong></div>
      </div></article>
      <article class="database-panel"><div class="panel-toolbar"><strong>Tablespace & recovery area</strong><span class="trend warning">Monitor capacity</span></div><div class="table-wrap"><table><thead><tr><th>Storage</th><th>Used</th><th>Capacity</th><th>Utilization</th></tr></thead><tbody>
        <tr><td>USERS</td><td>42 GB</td><td>80 GB</td><td><span class="status up">52%</span></td></tr><tr><td>TEMP</td><td>18 GB</td><td>24 GB</td><td><span class="status degraded">75%</span></td></tr><tr><td>FRA</td><td>310 GB</td><td>500 GB</td><td><span class="status up">62%</span></td></tr>
      </tbody></table></div></article>
      <article class="database-panel oracle-waits"><div class="panel-toolbar"><strong>Top wait events</strong><small>Recent instance waits</small></div><div class="table-wrap"><table><thead><tr><th>Wait event</th><th>Waits</th><th>Total time</th></tr></thead><tbody><tr><td>db file sequential read</td><td>1,284</td><td>18.2 sec</td></tr><tr><td>log file sync</td><td>382</td><td>4.7 sec</td></tr><tr><td>enq: TX - row lock contention</td><td>12</td><td>1.3 sec</td></tr></tbody></table></div></article>
    </section>` : ""}
    <section class="detail-lists">
      <article class="database-panel"><div class="panel-toolbar"><strong>Slow queries</strong><button class="filter-button">View all</button></div><div class="table-wrap"><table><thead><tr><th>Query digest</th><th>Duration</th><th>Client</th></tr></thead><tbody>
        <tr><td><code>SELECT * FROM payments WHERE...</code></td><td>2,840 ms</td><td>10.0.8.42</td></tr>
        <tr><td><code>UPDATE inventory SET stock...</code></td><td>1,920 ms</td><td>10.0.8.15</td></tr>
        <tr><td><code>SELECT COUNT(*) FROM sessions...</code></td><td>1,480 ms</td><td>10.0.8.71</td></tr>
      </tbody></table></div></article>
      <article class="database-panel"><div class="panel-toolbar"><strong>Locking sessions</strong><button class="filter-button">View all</button></div><div class="table-wrap"><table><thead><tr><th>Blocked PID</th><th>Blocking PID</th><th>Wait</th></tr></thead><tbody>
        <tr><td>8412</td><td>7291</td><td>4.8 sec</td></tr><tr><td>8550</td><td>7291</td><td>2.1 sec</td></tr><tr><td>—</td><td>—</td><td>No active locks</td></tr>
      </tbody></table></div></article>
    </section>`;
  const rangeQuery = new URLSearchParams(window.location.search);
  if (rangeQuery.has("from")) view.querySelector("#rangeFrom").value = rangeQuery.get("from");
  if (rangeQuery.has("to")) view.querySelector("#rangeTo").value = rangeQuery.get("to");
  view.querySelector("#detailBack").addEventListener("click", () => {
    stopDetailMetricsPolling();
    view.classList.add("hidden");
    if (detailReturnView === "dashboard") document.getElementById("dashboardView").classList.remove("hidden");
    else if (detailReturnView === "topology") {
      document.getElementById("topologyView").classList.remove("hidden");
      renderTopologyPage();
    }
    else {
      document.getElementById("databaseView").classList.remove("hidden");
      if (detailReturnView === "databases") renderDatabasesPage();
      if (detailReturnView === "alerts") renderAlertsPage();
    }
    document.getElementById("pageTitle").textContent = detailReturnView === "dashboard" ? "Overview" : detailReturnView.charAt(0).toUpperCase() + detailReturnView.slice(1);
    document.querySelectorAll(".nav-item[data-view]").forEach(item => item.classList.toggle("active", item.dataset.view === detailReturnView));
    history.pushState({ view:detailReturnView }, "", detailReturnView === "topology" ? `/topology/${topologyState.selectedSlug}` : "/");
    currentNavView = detailReturnView;
  });
  view.querySelector("#detailEdit").classList.toggle("hidden", !["ADMIN","DBA"].includes(currentSessionRole()));
  view.querySelector("#detailEdit").addEventListener("click", () => openDatabaseForm(db));
  view.querySelectorAll("[data-range]").forEach(button => button.addEventListener("click", () => {
    if (button.dataset.range === "custom") {
      selectedMetricRange = "custom";
      view.querySelector("#customRangeBar").classList.remove("hidden");
      view.querySelectorAll("[data-range]").forEach(item => item.classList.remove("active"));
      button.classList.add("active");
      return;
    }
    selectedMetricRange = button.dataset.range;
    view.querySelectorAll("[data-range]").forEach(item => item.classList.remove("active"));
    button.classList.add("active");
    history.replaceState({ detailId:db.id }, "", `/databases/${db.id}/metrics?range=${selectedMetricRange}`);
    refreshDetailMetrics(db);
  }));
  view.querySelector("#applyCustomRange").addEventListener("click", () => {
    const from = view.querySelector("#rangeFrom").value;
    const to = view.querySelector("#rangeTo").value;
    if (!from || !to || new Date(to) <= new Date(from)) { toast("Choose a valid custom date range"); return; }
    selectedMetricRange = "custom";
    history.replaceState({ detailId:db.id }, "", `/databases/${db.id}/metrics?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
    refreshDetailMetrics(db, { from, to });
  });
  view.querySelector("#detailRefresh").addEventListener("click", () => refreshDetailMetrics(db));
  refreshDetailMetrics(db);
  detailMetricsTimer = setInterval(() => refreshDetailMetrics(db), 10000);
}

function renderMetricChart(points, series, chartId) {
  if (!points.length) return `<div class="metric-chart-empty">No PostgreSQL samples in this time range yet.</div>`;
  const width = 700;
  const height = 205;
  const left = 42;
  const right = 12;
  const top = 12;
  const bottom = 29;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const maxValue = Math.max(1, ...series.flatMap(item => points.map(point => Number(point[item.key]) || 0)));
  const xAt = index => left + (points.length < 2 ? plotWidth / 2 : index / (points.length - 1) * plotWidth);
  const yAt = value => top + plotHeight - (Math.max(0, Number(value) || 0) / maxValue) * plotHeight;
  const grid = [0, 1, 2, 3].map(index => {
    const ratio = index / 3;
    const y = top + ratio * plotHeight;
    const label = (maxValue * (1 - ratio)).toLocaleString(undefined, { maximumFractionDigits:1 });
    return `<path d="M${left} ${y}H${width - right}" class="metric-grid-line"/><text x="${left - 6}" y="${y + 3}" text-anchor="end" class="metric-axis-label">${label}</text>`;
  }).join("");
  const lines = series.map((item, seriesIndex) => {
    const coordinates = points.map((point, index) => `${xAt(index)},${yAt(point[item.key])}`);
    const linePath = coordinates.map((position, index) => `${index ? "L" : "M"}${position}`).join(" ");
    const firstX = xAt(0);
    const lastX = xAt(points.length - 1);
    const areaPath = `${linePath} L${lastX},${top + plotHeight} L${firstX},${top + plotHeight} Z`;
    const gradientId = `${chartId}-fill-${seriesIndex}`;
    return `<defs><linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${item.color}" stop-opacity=".2"/><stop offset="1" stop-color="${item.color}" stop-opacity="0"/></linearGradient></defs><path d="${areaPath}" fill="url(#${gradientId})"/><path d="${linePath}" fill="none" stroke="${item.color}" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`;
  }).join("");
  const timeAt = index => new Date(points[index].timestamp).toLocaleTimeString([], { hour:"2-digit", minute:"2-digit", second:"2-digit" });
  const labels = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])].map(index =>
    `<text x="${xAt(index)}" y="${height - 5}" text-anchor="${index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"}" class="metric-axis-label">${escapeTopologyText(timeAt(index))}</text>`
  ).join("");
  return `<svg class="live-metric-chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="Live PostgreSQL metrics chart"><g>${grid}</g>${lines}<g>${labels}</g></svg><div class="metric-chart-legend">${series.map(item => `<span><i style="background:${item.color}"></i>${escapeTopologyText(item.label)}</span>`).join("")}<small>Latest ${new Date(points[points.length - 1].timestamp).toLocaleTimeString()}</small></div>`;
}

async function refreshDetailMetrics(db, customRange = null) {
  const hostChart = document.getElementById("hostMetricChart");
  const databaseChart = document.getElementById("databaseMetricChart");
  if (!hostChart || !databaseChart || document.getElementById("detailView").classList.contains("hidden")) return;
  const requestId = ++detailMetricsRequest;
  const params = new URLSearchParams({ range:selectedMetricRange === "custom" ? "1h" : selectedMetricRange });
  let selectedCustomRange = customRange;
  if (!selectedCustomRange && selectedMetricRange === "custom") {
    selectedCustomRange = {
      from:document.getElementById("rangeFrom").value,
      to:document.getElementById("rangeTo").value
    };
  }
  if (selectedCustomRange?.from && selectedCustomRange?.to) {
    params.set("from", selectedCustomRange.from);
    params.set("to", selectedCustomRange.to);
  }
  try {
    const response = await fetch(`/api/v1/metrics/postgres?${params}`);
    if (!response.ok) throw new Error(`Metrics request failed with HTTP ${response.status}`);
    const result = await response.json();
    if (requestId !== detailMetricsRequest || document.getElementById("detailView").classList.contains("hidden")) return;
    const points = Array.isArray(result.metrics) ? result.metrics : [];
    const latest = result.current || points[points.length - 1];
    if (!latest) {
      hostChart.innerHTML = `<div class="metric-chart-empty">No host metrics are available yet.</div>`;
      databaseChart.innerHTML = `<div class="metric-chart-empty">No PostgreSQL metrics are available yet.</div>`;
      return;
    }
    document.getElementById("detailCpuValue").textContent = `${latest.hostCpuPct.toFixed(1)}%`;
    document.getElementById("detailMemoryValue").textContent = `${latest.hostMemoryPct.toFixed(1)}%`;
    document.getElementById("detailSessionsValue").textContent = latest.activeSessions.toLocaleString();
    document.getElementById("detailTpsValue").textContent = latest.transactionsPerSec.toFixed(2);
    hostChart.innerHTML = renderMetricChart(points, [
      { key:"hostCpuPct", label:"Host CPU %", color:"#43866a" },
      { key:"hostMemoryPct", label:"Host memory %", color:"#557baf" }
    ], "host-metrics");
    databaseChart.innerHTML = renderMetricChart(points, [
      { key:"transactionsPerSec", label:"Transactions/s", color:"#43866a" },
      { key:"rowsPerSec", label:"Rows processed/s", color:"#557baf" }
    ], "postgres-throughput");
    hostChart.dataset.source = result.source?.host || "FerroDB host";
    databaseChart.dataset.source = result.source?.database || "PostgreSQL";
    detailMetricsErrorNotified = false;
  } catch (error) {
    console.error("Could not refresh PostgreSQL metrics:", error);
    if (requestId !== detailMetricsRequest) return;
    hostChart.innerHTML = `<div class="metric-chart-empty error">Live host metrics could not be loaded.</div>`;
    databaseChart.innerHTML = `<div class="metric-chart-empty error">PostgreSQL metrics could not be loaded.</div>`;
    if (!detailMetricsErrorNotified) {
      toast("Live metrics are unavailable. Check the PostgreSQL connection.");
      detailMetricsErrorNotified = true;
    }
  }
}

function openDatabaseForm(db = null) {
  const isEdit = Boolean(db);
  modal.innerHTML = `
    <div class="modal-header"><div><h2>${isEdit ? "Edit database" : "Add database"}</h2></div><button class="modal-close">×</button></div>
    <div class="form-body">
      <div class="form-field full"><label>Database name</label><input id="formName" value="${db ? db.name : ""}" placeholder="e.g. production-postgres"></div>
      <div class="form-field"><label>Database type</label><select id="formType">${["POSTGRES","SQLSERVER","REDIS","MONGODB","ORACLE","MYSQL"].map(type => `<option ${db && db.type === type ? "selected" : ""}>${type}</option>`).join("")}</select></div>
      <div class="form-field"><label>Host / endpoint</label><input id="formHost" value="${db ? db.host : ""}" placeholder="10.0.0.10"></div>
      <div class="form-field"><label>Port</label><input id="formPort" value="${db ? db.port : "5432"}" type="number"></div>
      <label class="check-row full"><input id="databaseSaas" type="checkbox" ${db?.isSaas ? "checked" : ""}><span><strong>Cloud / SaaS instance</strong><small>Hosted database service</small></span></label>
      <label class="check-row full"><input id="databaseActive" type="checkbox" ${db?.isActive === false ? "" : "checked"}><span><strong>Active monitoring</strong><small>Include in collector polling</small></span></label>
      <div id="engineFields" class="form-field full"></div>
      <div class="form-field"><label>Username</label><input id="formUsername" placeholder="${isEdit ? "Leave blank to keep stored" : "monitor_user"}"></div>
      <div class="form-field"><label>Password</label><input id="formPassword" type="password" placeholder="${isEdit ? "Leave blank to keep stored" : "Enter password"}" autocomplete="new-password"></div>
      <div class="form-field full"><label>Connection notes</label><textarea id="formNotes" placeholder="Optional configuration notes"></textarea></div>
    </div>
    <div class="modal-footer"><button class="cancel">Cancel</button><button id="testDatabaseConnection" class="cancel">Test connection</button><button class="save">Save database</button></div>`;
  backdrop.classList.remove("hidden");
  modal.querySelector(".modal-close").addEventListener("click", closeModal);
  modal.querySelector(".cancel").addEventListener("click", closeModal);
  const type = modal.querySelector("#formType");
  const engineFields = modal.querySelector("#engineFields");
  function updateEngineFields() {
    const selected = type.value;
    const ports = { POSTGRES:5432, SQLSERVER:1433, REDIS:6379, MONGODB:27017, ORACLE:1521, MYSQL:3306 };
    modal.querySelector("#formPort").value = db && db.type === selected ? db.port : ports[selected];
    let fields = "";
    if (selected === "ORACLE") {
      const config = db?.type === selected ? db.config || {} : {};
      fields = `<div class="form-grid oracle-form-grid">
        <div class="form-field"><label>Deployment</label><select id="oracleDeployment"><option value="on_premise" ${config.deployment === "on_premise" ? "selected" : ""}>Self-hosted / On-premise</option><option value="oci" ${config.deployment === "oci" ? "selected" : ""}>Oracle Cloud / OCI</option><option value="rds" ${config.deployment === "rds" ? "selected" : ""}>Amazon RDS</option></select></div>
        <div class="form-field"><label>Identifier type</label><select id="oracleIdentifier"><option value="service_name" ${config.identifier !== "sid" ? "selected" : ""}>Service name</option><option value="sid" ${config.identifier === "sid" ? "selected" : ""}>SID (legacy)</option></select></div>
        <div class="form-field"><label id="oracleIdentifierLabel">${config.identifier === "sid" ? "SID" : "Service name"}</label><input id="oracleIdentifierValue" value="${db?.type === selected ? db.dbName : ""}" placeholder="${config.identifier === "sid" ? "ORCL" : "orclpdb1.prod.internal"}"></div>
        <div class="form-field"><label>TNS alias (optional)</label><input id="oracleTns" value="${config.tns || ""}" placeholder="Optional alias"></div>
        <div class="form-field"><label>Protocol</label><select id="oracleProtocol"><option value="tcp" ${config.protocol !== "tcps" ? "selected" : ""}>TCP</option><option value="tcps" ${config.protocol === "tcps" ? "selected" : ""}>TCPS (TLS)</option></select></div>
        <label class="check-row"><input id="oracleSysdba" type="checkbox" ${config.sysdba ? "checked" : ""}><span><strong>Connect as SYSDBA</strong><small>Elevated Oracle privilege</small></span></label>
        <label class="check-row"><input id="oracleCollectSql" type="checkbox" ${config.collectSlowSql === false ? "" : "checked"}><span><strong>Collect top slow SQL</strong><small>Top ${config.slowSqlLimit || 20} queries per poll</small></span></label>
        <div class="form-field"><label>Slow SQL limit</label><input id="oracleSlowLimit" type="number" min="1" max="100" value="${config.slowSqlLimit || 20}"></div>
        <label class="check-row"><input id="oracleCollectLocks" type="checkbox" ${config.collectLocks === false ? "" : "checked"}><span><strong>Collect locking tree</strong><small>Capture blocking sessions</small></span></label>
        <div class="form-field"><label>Polling interval</label><select id="oraclePoll"><option value="60" ${config.pollInterval === 30 ? "" : "selected"}>60 seconds</option><option value="30" ${config.pollInterval === 30 ? "selected" : ""}>30 seconds</option></select></div>
        <div class="form-field oracle-wallet ${config.protocol === "tcps" ? "" : "hidden"}"><label>Wallet / CA certificate (PEM)</label><textarea id="oracleWallet" placeholder="Paste wallet or CA PEM for TCPS">${config.hasWallet ? "•••••••• (stored — leave blank to keep)" : ""}</textarea></div>
      </div>`;
    } else if (selected === "REDIS") {
      fields = `<div class="form-grid"><div class="form-field"><label>Redis DB index</label><input id="redisIndex" type="number" min="0" max="15" value="${db?.type === selected ? db.dbName.replace("db-","") : "0"}"></div><label class="check-row"><input id="redisTls" type="checkbox" ${config.tls ? "checked" : ""}><span><strong>Enable TLS</strong><small>Use a secure Redis connection</small></span></label></div>`;
    } else if (selected === "MONGODB") {
      fields = `<div class="form-grid"><div class="form-field"><label>Database name</label><input id="mongoDbName" value="${db?.type === selected ? db.dbName : ""}" placeholder="analytics"></div><div class="form-field"><label>Auth source</label><input id="mongoAuthSource" value="${config.authSource || "admin"}"></div><label class="check-row"><input id="mongoTls" type="checkbox" ${config.tls ? "checked" : ""}><span><strong>Enable TLS</strong><small>Use a secure MongoDB connection</small></span></label></div>`;
    } else if (selected === "SQLSERVER") {
      fields = `<div class="form-grid"><div class="form-field"><label>Database name</label><input id="sqlDbName" value="${db?.type === selected ? db.dbName : ""}" placeholder="ERP_PROD"></div><div class="form-field"><label>Instance name</label><input id="sqlInstanceName" value="${config.instanceName || ""}" placeholder="Optional"></div><label class="check-row"><input id="sqlTrustCertificate" type="checkbox" ${config.trustServerCertificate ? "checked" : ""}><span><strong>Trust server certificate</strong><small>Allow local development certificates</small></span></label></div>`;
    } else {
      fields = `<div class="form-grid"><div class="form-field"><label>${selected === "POSTGRES" ? "Database name" : "Schema / database"}</label><input id="standardDbName" value="${db?.type === selected ? db.dbName : ""}" placeholder="production"></div><div class="form-field"><label>SSL mode</label><select id="databaseSslMode"><option value="disable" ${config.sslMode === "disable" || !config.sslMode ? "selected" : ""}>disable</option><option value="require" ${config.sslMode === "require" ? "selected" : ""}>require</option><option value="verify-full" ${config.sslMode === "verify-full" ? "selected" : ""}>verify-full</option></select></div></div>`;
    }
    engineFields.innerHTML = fields;
    if (selected === "ORACLE") {
      const identifier = modal.querySelector("#oracleIdentifier");
      const protocol = modal.querySelector("#oracleProtocol");
      const deployment = modal.querySelector("#oracleDeployment");
      const port = modal.querySelector("#formPort");
      const label = modal.querySelector("#oracleIdentifierLabel");
      identifier.addEventListener("change", () => {
        label.textContent = identifier.value === "sid" ? "SID" : "Service name";
        modal.querySelector("#oracleIdentifierValue").placeholder = identifier.value === "sid" ? "ORCL" : "orclpdb1.prod.internal";
      });
      protocol.addEventListener("change", () => {
        const isTls = protocol.value === "tcps";
        modal.querySelector(".oracle-wallet").classList.toggle("hidden", !isTls);
        if (isTls && Number(port.value) === 1521) port.value = 2484;
        if (!isTls && Number(port.value) === 2484) port.value = 1521;
      });
      deployment.addEventListener("change", () => {
        const isCloud = deployment.value !== "on_premise";
        modal.querySelector("#databaseSaas").checked = isCloud;
        if (isCloud) {
          protocol.value = "tcps";
          if (Number(port.value) === 1521) port.value = 2484;
          modal.querySelector(".oracle-wallet").classList.remove("hidden");
        }
      });
    }
  }
  updateEngineFields();
  type.addEventListener("change", () => {
    updateEngineFields();
  });
  function currentDatabaseForm() {
    const selected = type.value;
    const port = Number(modal.querySelector("#formPort").value);
    const databaseNameInput = modal.querySelector("#redisIndex") ||
      modal.querySelector("#oracleIdentifierValue") ||
      modal.querySelector("#mongoDbName") ||
      modal.querySelector("#sqlDbName") ||
      modal.querySelector("#standardDbName");
    const rawDbName = databaseNameInput?.value.trim() || (isEdit && db.type === selected ? db.dbName : "");
    const dbName = selected === "REDIS" ? `db-${rawDbName}` : rawDbName;
    let config = {};
    if (selected === "ORACLE") {
      config = {
        deployment:modal.querySelector("#oracleDeployment").value,
        identifier:modal.querySelector("#oracleIdentifier").value,
        tns:modal.querySelector("#oracleTns").value.trim() || null,
        protocol:modal.querySelector("#oracleProtocol").value,
        sysdba:modal.querySelector("#oracleSysdba").checked,
        collectSlowSql:modal.querySelector("#oracleCollectSql").checked,
        slowSqlLimit:Number(modal.querySelector("#oracleSlowLimit").value),
        collectLocks:modal.querySelector("#oracleCollectLocks").checked,
        pollInterval:Number(modal.querySelector("#oraclePoll").value),
        hasWallet:Boolean(modal.querySelector("#oracleWallet")?.value.trim() || db?.config?.hasWallet)
      };
    } else if (selected === "REDIS") {
      config = { dbIndex:Number(rawDbName), tls:modal.querySelector("#redisTls").checked };
    } else if (selected === "MONGODB") {
      config = {
        authSource:modal.querySelector("#mongoAuthSource").value.trim() || "admin",
        tls:modal.querySelector("#mongoTls").checked
      };
    } else if (selected === "SQLSERVER") {
      config = {
        instanceName:modal.querySelector("#sqlInstanceName").value.trim() || null,
        trustServerCertificate:modal.querySelector("#sqlTrustCertificate").checked
      };
    } else {
      config = { sslMode:modal.querySelector("#databaseSslMode").value };
    }
    return {
      database:{
        ...(isEdit ? { id:db.id } : {}),
        name:modal.querySelector("#formName").value.trim(),
        type:selected,
        host:modal.querySelector("#formHost").value.trim(),
        port,
        dbName,
        isSaas:modal.querySelector("#databaseSaas").checked,
        isActive:modal.querySelector("#databaseActive").checked,
        config
      },
      username:modal.querySelector("#formUsername").value.trim(),
      password:modal.querySelector("#formPassword").value,
      config
    };
  }
  modal.querySelector("#testDatabaseConnection").addEventListener("click", async event => {
    const button = event.currentTarget;
    const form = currentDatabaseForm();
    const { name, host, port, dbName, type:engine } = form.database;
    if (!name || !host || !Number.isInteger(port) || port < 1 || port > 65535 || !dbName) {
      toast("Enter the database name, host, port, and database identifier first");
      return;
    }
    if (form.username && !form.password) {
      toast("Enter the password when changing the monitoring username");
      return;
    }
    if (engine === "ORACLE") {
      if (!Number.isInteger(form.config.slowSqlLimit) || form.config.slowSqlLimit < 1 || form.config.slowSqlLimit > 100) {
        toast("Slow SQL limit must be between 1 and 100");
        return;
      }
      if (form.config.protocol === "tcps" && !form.config.hasWallet) {
        toast("A wallet or CA certificate is required for Oracle TCPS");
        return;
      }
    }
    if (engine === "REDIS" && (!Number.isInteger(form.config.dbIndex) || form.config.dbIndex < 0 || form.config.dbIndex > 15)) {
      toast("Redis database index must be from 0 to 15");
      return;
    }
    button.disabled = true;
    try {
      const response = await fetch("/api/v1/databases/test-connection", {
        method:"POST",
        headers:{ "Content-Type":"application/json" },
        body:JSON.stringify({
          database:form.database,
          ...(form.password ? { credentials:{ username:form.username || undefined, password:form.password } } : {})
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Connection test failed with HTTP ${response.status}`);
      toast(`Connection successful · ${Number(result.connections).toLocaleString()} connections`);
    } catch (error) {
      toast(error.message || "Connection test failed");
    } finally {
      button.disabled = false;
    }
  });
  modal.querySelector(".save").addEventListener("click", async () => {
    const form = currentDatabaseForm();
    const { name, host, port, dbName } = form.database;
    if (!name) { modal.querySelector("#formName").focus(); toast("Database name is required"); return; }
    if (!host) { modal.querySelector("#formHost").focus(); toast("Host or endpoint is required"); return; }
    if (!Number.isInteger(port) || port < 1 || port > 65535) { modal.querySelector("#formPort").focus(); toast("A valid target port is required"); return; }
    if (!dbName) { toast("Database name or index is required"); return; }
    if (form.username && !form.password) {
      modal.querySelector("#formPassword").focus();
      toast("Enter the password to save monitoring credentials");
      return;
    }
    if (form.password && form.password.length > 4096) {
      modal.querySelector("#formPassword").focus();
      toast("Password must be no longer than 4096 characters");
      return;
    }
    if (isEdit) {
      Object.assign(db, {
        ...form.database,
        connections:null,
        tps:"0",
        status:"CHECKING"
      });
    } else {
      db = {
        id:Date.now(),
        ...form.database,
        connections:null,
        tps:"0",
        status:"CHECKING"
      };
      databases.unshift(db);
    }
    recordAudit(isEdit ? "UPDATE_DATABASE" : "CREATE_DATABASE", name,
      isEdit ? "Database configuration updated" : "Database added to inventory");
    try {
      await stateSaveQueue;
    } catch (error) {
      console.error("Could not save database inventory:", error);
      toast("Database inventory could not be saved.");
      return;
    }
    if (form.password) {
      try {
        const response = await fetch(`/api/v1/databases/${db.id}/credentials`, {
          method:"PUT",
          headers:{ "Content-Type":"application/json" },
          body:JSON.stringify({ username:form.username || undefined, password:form.password })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || `Credential save failed with HTTP ${response.status}`);
      } catch (error) {
        console.error("Could not save encrypted target credentials:", error);
        closeModal();
        renderDatabaseTable();
        if (!document.getElementById("databaseView").classList.contains("hidden")) renderDatabasesPage();
        toast(`Inventory saved, but credentials were not saved: ${error.message}`);
        return;
      }
    }
    closeModal();
    renderDatabaseTable();
    if (!document.getElementById("databaseView").classList.contains("hidden")) renderDatabasesPage();
    await refreshLiveDatabaseMetrics(true);
    toast(isEdit ? "Database updated successfully" : "Database added successfully");
  });
}

document.getElementById("addDatabaseButton").addEventListener("click", () => openDatabaseForm());
document.getElementById("panelAddButton").addEventListener("click", () => openDatabaseForm());

function openUserForm(user = null) {
  const isEdit = Boolean(user);
  modal.innerHTML = `
    <div class="modal-header"><div><h2>${isEdit ? "Edit user" : "Add user"}</h2></div><button class="modal-close">×</button></div>
    <div class="form-body">
      <div class="form-field"><label>Full name</label><input id="userName" value="${user ? user.name : ""}" placeholder="Alex Morgan"></div>
      <div class="form-field"><label>Email address</label><input id="userEmail" type="email" value="${user ? user.email : ""}" placeholder="name@company.com"></div>
      <div class="form-field"><label>Role</label><select id="userRole"><option ${user?.role === "ADMIN" ? "selected" : ""}>ADMIN</option><option ${user?.role === "DBA" ? "selected" : ""}>DBA</option><option ${!user || user.role === "VIEWER" ? "selected" : ""}>VIEWER</option></select></div>
      <div class="form-field"><label>Account status</label><select id="userStatus"><option ${!user || user.status === "Active" ? "selected" : ""}>Active</option><option ${user?.status === "Disabled" ? "selected" : ""}>Disabled</option></select></div>
      <div class="form-field full"><label>${isEdit ? "New password" : "Temporary password"}</label><input id="userPassword" type="password" placeholder="${isEdit ? "Leave blank to keep current password" : "Minimum 8 characters"}"></div>
    </div>
    <div class="modal-footer"><button class="cancel">Cancel</button><button class="save">${isEdit ? "Save changes" : "Create user"}</button></div>`;
  backdrop.classList.remove("hidden");
  modal.querySelector(".modal-close").addEventListener("click", closeModal);
  modal.querySelector(".cancel").addEventListener("click", closeModal);
  modal.querySelector(".save").addEventListener("click", () => {
    const name = modal.querySelector("#userName").value.trim();
    const email = modal.querySelector("#userEmail").value.trim();
    const password = modal.querySelector("#userPassword").value;
    if (!name) { modal.querySelector("#userName").focus(); toast("Full name is required"); return; }
    if (!email || !email.includes("@")) { modal.querySelector("#userEmail").focus(); toast("A valid email is required"); return; }
    if (!isEdit && (!password || password.length < 8)) { modal.querySelector("#userPassword").focus(); toast("Password must contain at least 8 characters"); return; }
    if (isEdit && password && password.length < 8) { modal.querySelector("#userPassword").focus(); toast("Password must contain at least 8 characters"); return; }
    if (isEdit) {
      Object.assign(user, { name, email, role:modal.querySelector("#userRole").value, status:modal.querySelector("#userStatus").value });
      if (password) user.password = password;
      recordAudit("UPDATE_USER", email, "User account updated");
    } else {
      const username = email.split("@")[0];
      users.unshift({ id:Date.now(), name, username, email, password, role:modal.querySelector("#userRole").value, status:modal.querySelector("#userStatus").value, lastLogin:"Never" });
      recordAudit("CREATE_USER", email, "User account created");
    }
    closeModal();
    renderUsersPage();
    toast(isEdit ? "User updated successfully" : "User created successfully");
  });
}

function toast(message) {
  const existing = document.querySelector(".toast");
  if (existing) existing.remove();
  const element = document.createElement("div");
  element.className = "toast";
  element.textContent = message;
  document.body.appendChild(element);
  setTimeout(() => element.remove(), 2600);
}
