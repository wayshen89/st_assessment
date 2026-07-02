# CSV Real-Time Collaboration

Upload a CSV, browse and search it, and edit it from multiple browser
sessions at once — with live conflict detection, a field-level diff view,
and user-driven conflict resolution.

> Work in progress. The full usage guide and design notes will replace this
> stub as the project lands.

## Quick start

```sh
docker compose up --build
```

Then open <http://localhost:8080>.

## Running the tests

```sh
# Integration tests need postgres published on port 5433 first:
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres

pnpm install
pnpm test            # or: pnpm test:coverage
```

## Documents

- [Assessment brief](docs/assessment-brief.md)
- Sample data: [`data/data.csv`](data/data.csv)
