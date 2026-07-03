# CSV Real-Time Collaboration

A web application for uploading CSV data and collaborating on it in real
time. Two browser sessions can view, search, edit, and resolve conflicts
on the same dataset simultaneously — changes propagate within 3 seconds.

## Quick Start

```sh
docker compose up --build
```

Open **http://localhost:8080** in two side-by-side browser windows.  
No `.env` file, no seed script, no manual migration — everything starts
from a single command.

## What You Can Do

1. **Upload** `data/data.csv` (500 rows) — progress bar shows transfer
   and processing stages.
2. **Browse** paginated data with adjustable page size (10 / 25 / 50 / 100).
3. **Search** across all fields — multi-word queries use AND semantics
   and work across line breaks in body text.
4. **Edit** records inline — optimistic locking prevents silent
   overwrites between concurrent editors.
5. **Detect conflicts** — uploading `data/data-modified.csv` surfaces
   field-level diffs for overlapping records.
6. **Resolve conflicts** — choose "Keep Current" or "Keep Incoming" per
   record; both windows sync instantly.
7. **Supersede** — re-uploading while conflicts are pending replaces
   them in place (one card per record, always "current vs. latest").

See [`docs/demo-script.md`](docs/demo-script.md) for a guided 10-step
walkthrough.

## Architecture

```
Browser A ──┐                              ┌── Browser B
             │    HTTP (REST) + Socket.IO    │
             ▼                              ▼
        ┌────────────────────────────────────────┐
        │              nginx (port 8080)         │
        │   static SPA  ·  /api proxy  ·  /ws   │
        └────────────────┬───────────────────────┘
                         │
        ┌────────────────▼───────────────────────┐
        │         Express + Socket.IO            │
        │  upload pipeline · record service      │
        │  search · conflict resolution          │
        │  broadcast (room-based routing)        │
        └────────────────┬───────────────────────┘
                         │
        ┌────────────────▼───────────────────────┐
        │          PostgreSQL 16                  │
        │  posts · entries · conflicts            │
        │  upload_batches · row_errors            │
        │  pg_trgm GIN indexes for search        │
        └────────────────────────────────────────┘
```

**Stack:** React + Vite + TypeScript / Express + Socket.IO / Prisma /
PostgreSQL 16 / Tailwind CSS + Lucide + Sonner / Vitest.

## Project Structure

```
├── data/                          # CSV test files
│   ├── data.csv                   # Original 500-row dataset
│   ├── data-modified.csv          # 15 changed + 5 new rows (for conflict demo)
│   └── data-modified-v2.csv       # Variant used by automated tests
├── docs/
│   ├── assessment-brief.md        # Original assessment instructions
│   └── demo-script.md             # 10-step demo walkthrough
├── nginx/                         # nginx config template
├── packages/
│   ├── shared/                    # Zod schemas, constants, error codes
│   ├── backend/                   # Express API + Socket.IO + Prisma
│   │   ├── prisma/                # Schema and migrations
│   │   ├── src/
│   │   │   ├── routes/            # upload, entries, conflicts, health
│   │   │   └── services/          # csv-parser, validation, reconciler,
│   │   │                          # upload, search, record, conflict,
│   │   │                          # broadcast
│   │   └── test/                  # Unit + integration tests
│   └── frontend/                  # React SPA
│       └── src/
│           ├── components/        # DataTable, FileUploader, ConflictPanel,
│           │                      # EditDialog, SearchBox, ConnectionStatus,
│           │                      # PaginationControls, etc.
│           ├── hooks/             # useSocket, useEntries, useConflicts, etc.
│           └── lib/               # API client, upload helper, utilities
├── scripts/
│   ├── commit-with-tests.sh       # Commit wrapper that enforces test pass
│   └── rt-smoke.ts                # Real-time smoke test script
├── docker-compose.yml             # Demo stack (postgres + backend + nginx)
└── docker-compose.dev.yml         # Dev override (exposes DB on host port 5433)
```

## Prerequisites (for local dev/tests only — Docker Quick Start needs nothing)

- Node.js >= 20
- pnpm >= 10 (`corepack enable` activates the version pinned in package.json)
- Docker Desktop (for PostgreSQL and the demo stack)

## Running Tests

Integration tests require a PostgreSQL instance. The dev compose
override exposes it on port 5433 (to avoid conflicts with a local
PostgreSQL on 5432):

```sh
# Start the test database
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres

# Install dependencies
pnpm install

# Run all tests with coverage
pnpm test:coverage

# Run only unit or integration tests
pnpm test                         # all tests
```

Current coverage:
- **shared:** 94.9% statements
- **backend:** 96.5% statements
- **frontend:** 71.0% statements (core logic — truncate, API client,
  upload helper, diff rendering, XSS escaping — is fully tested)

## Development

```sh
# Full stack via Docker (same as Quick Start, plus postgres on host port 5433)
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build

# Or just the database, then run services locally
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres

cd packages/frontend && pnpm dev   # Vite on port 5173
```

## Design Decisions

- **Socket.IO** for real-time — built-in rooms, auto-reconnect, HTTP fallback
- **Synchronous upload** — 500 rows completes in < 1 s; no need for a job queue
- **Hybrid conflict detection** — new rows insert immediately, overlapping rows become pending conflicts for user resolution
- **Supersede-in-place** — at most one pending conflict per record (partial unique index), newer uploads replace older pending diffs
- **Optimistic locking** — `version` column + conditional update; 409 on stale write with current values returned
- **Per-event broadcast routing** — progress to uploader only, changes to others, resolved to everyone
- **Term-split AND search** — whitespace-split terms with ILIKE + pg_trgm GIN indexes; naturally matches across line breaks
- **nginx reverse proxy** — single origin eliminates CORS; static SPA + `/api` + `/socket.io` proxy
