const { Client } = require("pg");
const mysql = require("mysql2/promise");
const sql = require("mssql");
const { MongoClient } = require("mongodb");
const { createClient } = require("redis");
const oracledb = require("oracledb");

class MissingCredentialsError extends Error {
  constructor(engine) {
    super(`Monitoring credentials are not configured for ${engine}`);
    this.code = "MISSING_CREDENTIALS";
  }
}

function requireCredentials(credentials, engine) {
  if (!credentials?.username || !credentials.password) {
    throw new MissingCredentialsError(engine);
  }
}

function matchesApplicationPostgres(database, applicationDatabaseUrl) {
  if (!applicationDatabaseUrl || database.type !== "POSTGRES") return false;
  const applicationUrl = new URL(applicationDatabaseUrl);
  const databaseName = decodeURIComponent(applicationUrl.pathname.replace(/^\/+/, ""));
  const loopbackHosts = new Set(["localhost", "127.0.0.1", "::1"]);
  return database.port === Number(applicationUrl.port || 5432) &&
    database.dbName === databaseName &&
    (database.host === applicationUrl.hostname ||
      (loopbackHosts.has(database.host) && loopbackHosts.has(applicationUrl.hostname)));
}

async function collectPostgres(database, credentials, sharedPool, applicationDatabaseUrl, timeoutMs) {
  if (matchesApplicationPostgres(database, applicationDatabaseUrl)) {
    const result = await sharedPool.query(
      `SELECT (stats.xact_commit + stats.xact_rollback)::text AS transaction_count,
              (SELECT COUNT(*)::integer FROM pg_stat_activity
               WHERE datname = $1 AND backend_type = 'client backend') AS connections
       FROM pg_stat_database AS stats
       WHERE stats.datname = $1`,
      [database.dbName]
    );
    if (!result.rows[0]) throw new Error(`PostgreSQL database '${database.dbName}' was not found`);
    return {
      connections:result.rows[0].connections,
      counter:result.rows[0].transaction_count
    };
  }

  requireCredentials(credentials, database.type);
  const client = new Client({
    host:database.host,
    port:database.port,
    database:database.dbName,
    user:credentials.username,
    password:credentials.password,
    ssl:database.config?.sslMode && database.config.sslMode !== "disable"
      ? { rejectUnauthorized:database.config.sslMode === "verify-full" }
      : false,
    connectionTimeoutMillis:timeoutMs,
    query_timeout:timeoutMs
  });
  try {
    await client.connect();
    const result = await client.query(
      `SELECT (stats.xact_commit + stats.xact_rollback)::text AS transaction_count,
              (SELECT COUNT(*)::integer FROM pg_stat_activity
               WHERE datname = $1 AND backend_type = 'client backend') AS connections
       FROM pg_stat_database AS stats
       WHERE stats.datname = $1`,
      [database.dbName]
    );
    if (!result.rows[0]) throw new Error(`PostgreSQL database '${database.dbName}' was not found`);
    return {
      connections:result.rows[0].connections,
      counter:result.rows[0].transaction_count
    };
  } finally {
    await client.end();
  }
}

async function collectMysql(database, credentials, timeoutMs) {
  requireCredentials(credentials, database.type);
  const connection = await mysql.createConnection({
    host:database.host,
    port:database.port,
    user:credentials.username,
    password:credentials.password,
    database:database.dbName,
    connectTimeout:timeoutMs,
    ssl:database.config?.sslMode && database.config.sslMode !== "disable"
      ? { rejectUnauthorized:database.config.sslMode === "verify-full" }
      : undefined,
    enableKeepAlive:false
  });
  try {
    const [rows] = await connection.query(
      "SHOW GLOBAL STATUS WHERE Variable_name IN ('Threads_connected','Com_commit','Com_rollback')"
    );
    const values = Object.fromEntries(rows.map(row => [row.Variable_name, row.Value]));
    if (!values.Threads_connected || values.Com_commit === undefined || values.Com_rollback === undefined) {
      throw new Error("MySQL did not return connection and transaction counters");
    }
    return {
      connections:Number(values.Threads_connected),
      counter:(BigInt(values.Com_commit) + BigInt(values.Com_rollback)).toString()
    };
  } finally {
    await connection.end();
  }
}

function parseRedisInfo(info) {
  return Object.fromEntries(info.split(/\r?\n/).flatMap(line => {
    if (!line || line.startsWith("#")) return [];
    const separator = line.indexOf(":");
    return separator < 0 ? [] : [[line.slice(0, separator), line.slice(separator + 1)]];
  }));
}

async function collectRedis(database, credentials, timeoutMs) {
  const redisDatabase = Number(String(database.dbName || "db-0").replace(/^db-/, ""));
  if (!Number.isInteger(redisDatabase) || redisDatabase < 0 || redisDatabase > 15) {
    throw new Error("Redis database index must be between 0 and 15");
  }
  const client = createClient({
    username:credentials?.username || undefined,
    password:credentials?.password || undefined,
    database:redisDatabase,
    socket:{
      host:database.host,
      port:database.port,
      tls:database.config?.tls === true,
      connectTimeout:timeoutMs,
      reconnectStrategy:false
    }
  });
  client.on("error", () => {});
  try {
    await client.connect();
    const [clientsInfo, statsInfo] = await Promise.all([
      client.info("clients"),
      client.info("stats")
    ]);
    const clients = parseRedisInfo(clientsInfo);
    const stats = parseRedisInfo(statsInfo);
    if (!clients.connected_clients || stats.total_commands_processed === undefined) {
      throw new Error("Redis INFO did not return client and command counters");
    }
    return {
      connections:Number(clients.connected_clients),
      counter:stats.total_commands_processed,
      tps:Number(stats.instantaneous_ops_per_sec || 0)
    };
  } finally {
    if (client.isOpen) client.destroy();
  }
}

async function collectMongo(database, credentials, timeoutMs) {
  if (Boolean(credentials?.username) !== Boolean(credentials?.password)) {
    throw new MissingCredentialsError(database.type);
  }
  const host = database.host.includes(":") ? `[${database.host}]` : database.host;
  const config = database.config || {};
  const client = new MongoClient(`mongodb://${host}:${database.port}`, {
    username:credentials?.username || undefined,
    password:credentials?.password || undefined,
    authSource:config.authSource || "admin",
    tls:config.tls === true,
    serverSelectionTimeoutMS:timeoutMs,
    connectTimeoutMS:timeoutMs,
    socketTimeoutMS:timeoutMs
  });
  try {
    await client.connect();
    const status = await client.db("admin").command({ serverStatus:1 });
    const ops = status.opcounters || {};
    const counter = ["insert", "query", "update", "delete", "getmore", "command"]
      .reduce((total, key) => total + Number(ops[key] || 0), 0);
    return {
      connections:Number(status.connections?.current || 0),
      counter:String(counter)
    };
  } finally {
    await client.close();
  }
}

async function collectSqlServer(database, credentials, timeoutMs) {
  requireCredentials(credentials, database.type);
  const config = database.config || {};
  const connection = new sql.ConnectionPool({
    user:credentials.username,
    password:credentials.password,
    server:database.host,
    port:database.port,
    database:database.dbName,
    connectionTimeout:timeoutMs,
    requestTimeout:timeoutMs,
    pool:{ min:0, max:1, idleTimeoutMillis:timeoutMs },
    options:{
      encrypt:database.isSaas === true,
      trustServerCertificate:config.trustServerCertificate === true,
      ...(config.instanceName ? { instanceName:config.instanceName } : {})
    }
  });
  try {
    await connection.connect();
    const result = await connection.request().query(`
      SELECT
        (SELECT COUNT(*) FROM sys.dm_exec_sessions WHERE is_user_process = 1) AS connections,
        (SELECT COALESCE(SUM(cntr_value), 0)
         FROM sys.dm_os_performance_counters
         WHERE counter_name = 'Transactions/sec'
           AND instance_name = DB_NAME()) AS transactions_per_sec
    `);
    const row = result.recordset[0];
    if (!row) throw new Error("SQL Server returned no monitoring metrics");
    return {
      connections:Number(row.connections),
      tps:Number(row.transactions_per_sec || 0)
    };
  } finally {
    await connection.close();
  }
}

async function collectOracle(database, credentials, timeoutMs) {
  requireCredentials(credentials, database.type);
  const config = database.config || {};
  const protocol = config.protocol === "tcps" ? "tcps" : "tcp";
  const connectString = config.identifier === "sid"
    ? `(DESCRIPTION=(ADDRESS=(PROTOCOL=${protocol})(HOST=${database.host})(PORT=${database.port}))(CONNECT_DATA=(SID=${database.dbName})))`
    : `${database.host}:${database.port}/${database.dbName}`;
  const connection = await oracledb.getConnection({
    user:credentials.username,
    password:credentials.password,
    connectString,
    connectionTimeout:timeoutMs,
    privilege:config.sysdba ? oracledb.SYSDBA : undefined
  });
  try {
    const result = await connection.execute(`
      SELECT
        (SELECT COUNT(*) FROM v$session WHERE username IS NOT NULL) AS connections,
        (SELECT SUM(value) FROM v$sysstat
         WHERE name IN ('user commits', 'user rollbacks')) AS transaction_count
      FROM dual
    `);
    const row = result.rows?.[0];
    if (!row) throw new Error("Oracle returned no monitoring metrics");
    return {
      connections:Number(row[0]),
      counter:String(row[1] || 0)
    };
  } finally {
    await connection.close();
  }
}

async function collectTargetMetrics(database, credentials, options) {
  const timeoutMs = options.timeoutMs || 5000;
  switch (database.type) {
    case "POSTGRES":
      return collectPostgres(database, credentials, options.sharedPool, options.applicationDatabaseUrl, timeoutMs);
    case "MYSQL":
    case "MARIADB":
      return collectMysql(database, credentials, timeoutMs);
    case "REDIS":
      return collectRedis(database, credentials, timeoutMs);
    case "MONGODB":
      return collectMongo(database, credentials, timeoutMs);
    case "SQLSERVER":
      return collectSqlServer(database, credentials, timeoutMs);
    case "ORACLE":
      return collectOracle(database, credentials, timeoutMs);
    default:
      throw new Error(`Monitoring is not implemented for engine '${database.type}'`);
  }
}

module.exports = { MissingCredentialsError, collectTargetMetrics, parseRedisInfo };
