# FerroDB Pulse

FerroDB Pulse is a multi-database monitoring system with a Node.js backend and a single-page frontend. It stores application state in PostgreSQL (`app_state` table) and exposes REST APIs at `/api/v1/state` and `/api/v1/version`.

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
├── package.json   # Node deps (pg, dotenv)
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
3. Check if `public.app_state` table exists
4. Check if stored state exists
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

Frontend fetches `/api/v1/state` and `/api/v1/version` from the same origin.

## Monitoring support

Database types supported: POSTGRES (5432), SQLSERVER (1433), REDIS (6379), MONGODB (27017), ORACLE (1521), MYSQL (3306).

## Scripts

- `npm run start` — start production server
- `npm run dev` — start dev server
- `npm test` — run Node test runner
