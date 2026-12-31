# FerroDB Pulse

FerroDB Pulse is a multi-database monitoring system with a Node.js backend and a single-page frontend. Application data is stored in typed PostgreSQL tables under `master` (`users`, `monitored_databases`, `alerts`, `alert_rules`, `maintenance_windows`, `audit_logs`, and `app_settings`). JSONB is limited to flexible configuration and extension fields. `public.app_versions` stores release versions. The former `public.app_state` JSONB table is retained as a migration backup and is no longer used for normal state operations.

## Project structure

```
ferrodb-pulse/
├── server.js      # Node.js HTTP server + pg Pool
├── app.js         # Frontend app logic
├── index.html     # Dashboard UI
├── styles.css     # Dashboard styles
├── topology.md    # Topology documentation
├── oracle.md      # Oracle documentation
├── alert.md       # Alert documentation
├── package.json   # Node deps (pg, redis, dotenv)
├── push.sh        # Git push helper
├── run.sh         # Run app with DB checks
└── .env           # DATABASE_URL (create manually, not committed)
```

## Prerequisites

- Node.js v18+
- PostgreSQL database accessible via `DATABASE_URL`
- Git (for push.sh)

## Setup

Create `.env` in the project root:

```
DATABASE_URL=postgres://user:password@host:5432/database
PORT=8080
```

Install dependencies:

```sh
npm install
```

## Run

### Option 1: run.sh (with database checks)

```sh
sh run.sh
```

`run.sh` will:
1. Check `.env` exists with `DATABASE_URL`
2. Verify database connectivity
3. Check database connectivity and allow the server to create its tables
4. Start the server and migrate existing `public.app_state` data on first startup
5. Install dependencies
6. Start the server at `http://localhost:8080`

### Option 2: manual

```sh
npm install
npm run start
```

Server runs on `http://localhost:8080` (or `PORT` env).

## Push to GitHub

```sh
sh push.sh
```

`push.sh` runs `git init`, adds the remote, sets branch to `main`, commits, and pushes to:
`https://github.com/harys-rifai/FerroDB-Pulse.git`

## API endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/v1/state` | Get stored application state |
| PUT | `/api/v1/state` | Save application state (JSON body) |
| GET | `/api/v1/version` | Get registered app version |

The frontend fetches `/api/v1/state` and `/api/v1/version` from the same origin. The state API keeps its existing JSON shape while PostgreSQL stores each collection in typed columns.

## Monitoring support

Database types supported: POSTGRES (5432), SQLSERVER (1433), REDIS (6379), MONGODB (27017), ORACLE (1521), MYSQL (3306).

## Scripts

- `npm run start` — start production server
- `npm run dev` — start dev server
- `npm test` — run Node test runner
