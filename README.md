# Amazon Review Snapshot Ingestion Demo

Write-only NestJS demo for ingesting Amazon product/review snapshots from local HTML into **two databases**:

- PostgreSQL: metadata + ingestion orchestration
- MongoDB: review corpus documents

Cross-DB key:

- `external_product_id = ASIN`

Detailed architecture, horizontal/vertical analysis, and sequence diagrams:  
`docs/architecture.md`

## MVP Scope

Included:

- parse product snapshot(s)
- parse review snapshot(s)
- normalize payloads
- upsert metadata in PostgreSQL
- idempotent bulk upsert reviews in MongoDB
- track ingestion runs (`PENDING/COMPLETED/FAILED`)

Excluded:

- read/query API
- pagination/search
- UI
- analytics read-models
- live scraping
- review history/versioning

## Why Two Databases

PostgreSQL stores normalized relational metadata:

- products, categories, brands, sellers, product-category links, ingestion runs

MongoDB stores review corpus:

- one review = one document
- high write volume expected vs metadata growth
- simple and scalable upsert path by compound key + hash

This is a pragmatic split, not a claim that SQL is impossible for reviews.

## Runtime Flow (High Level)

`POST /admin/import/product` or `POST /admin/import/snapshots`:

1. resolve snapshot source from filesystem
2. create `ingestion_run` (`PENDING`) in PostgreSQL
3. parse product + upsert metadata in PostgreSQL
4. parse reviews + compute `contentHash`
5. bulk upsert reviews in MongoDB
6. update `products.latest_reviewed_at_seen`
7. mark run `COMPLETED`
8. on error -> mark run `FAILED`

No distributed transaction across Postgres and Mongo; consistency is application-level orchestration.

## Idempotency

Review identity:

- `(externalProductId, externalReviewId)`

Change detection:

- `contentHash` from review meaningful fields

Rules:

- new review -> `insert`
- same hash -> `unchanged` (no-op)
- changed hash -> `update`

## Project Layout

```text
src/
  app.module.ts
  main.ts
  app.controller.ts
  modules/
    admin/
    parser/
    catalog/
    reviews/
  infrastructure/
    filesystem/
    normalization/
    hashing/
    persistence/
      postgres/
      mongo/
  common/
    types/
    constants/
    utils/
prisma/
  postgres/
    schema.prisma
    migrations/
  mongo/
    schema.prisma
snapshots/
docs/
test/
```

## Quick Start

1. Install dependencies

```bash
npm install
```

2. Start databases

```bash
docker compose up -d
```

3. Prepare Prisma

```bash
npm run prisma:generate
npm run prisma:migrate:pg
npm run prisma:push:mongo
```

4. Build and run

```bash
npm run build
npm run start:prod
```

Swagger:

- `http://localhost:3000/docs`

## Environment Variables

See `.env.example`.

Required:

- `PORT`
- `PRISMA_QUERY_LOG`
- `POSTGRES_URL`
- `MONGO_URL`

Note: read/write DI tokens are preserved, but in MVP both tokens for each DB share one singleton Prisma client instance.

## Write Endpoints

- `POST /admin/import/product`
- `POST /admin/import/snapshots`
- `GET /health`

Example:

```bash
curl -X POST http://localhost:3000/admin/import/product \
  -H "Content-Type: application/json" \
  -d '{"externalProductId":"B0BS1QCFHX"}'
```

## Verification

```bash
npm run lint
npm run build
npm test -- --runInBand
npm run test:e2e -- --runInBand
```

## Troubleshooting (Windows)

### EPERM on build (`query_engine-windows.dll.node`)

If `npm run build` fails with `EPERM ... unlink ... query_engine-windows.dll.node`, stop running app processes that keep Prisma DLL locked, then rerun build:

```powershell
Get-CimInstance Win32_Process -Filter "name='node.exe'" |
  Where-Object { $_.CommandLine -match 'dist/main|npm run start:prod' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force }

npm run build
```

### e2e import alias `@/` resolution

`test/jest-e2e.json` already contains:

- `"^@/(.*)$": "<rootDir>/../src/$1"`

If alias errors appear, verify this mapper first.

## Limitations And Future Improvements

Current limitations:

- synchronous ingestion via HTTP trigger
- no queue/retry orchestration
- no read-side API
- no outbox/event bus

Future improvements:

- queue/background jobs
- retry/backoff policies
- outbox/event-driven sync
- richer normalization
- deep-sync vs fast-sync modes
- batch import by category
- read API + pagination
