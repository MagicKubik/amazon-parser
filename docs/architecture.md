# Architecture

## Scope And Boundaries

This demo is intentionally **write-side only**:

- parse local HTML snapshots
- normalize product/review payloads
- persist metadata in PostgreSQL
- persist review corpus in MongoDB
- track ingestion runs in PostgreSQL

Out of scope:

- read/query API
- pagination/search endpoints
- UI/analytics read models
- live scraping
- review history/versioning

## Why Dual Storage

### PostgreSQL (metadata + orchestration)

Relational entities with constraints and relations:

- `products`
- `brands`
- `sellers`
- `categories`
- `product_categories`
- `ingestion_runs`

### MongoDB (review corpus)

Write-heavy document corpus:

- collection `reviews`
- review identity: `(externalProductId, externalReviewId)`
- idempotency by `contentHash`

This is not "SQL is impossible for reviews".  
It is a pragmatic split: metadata stays normalized in SQL, high-volume review writes are isolated in a document store.

## Cross-DB Identity

Single cross-database key:

- `external_product_id = ASIN`

Why:

- stable external identifier in Amazon context
- available in both product and review snapshots
- less mutable than title/slug/model display strings

## Horizontal Analysis (Codebase Structure)

## Module Map

```text
src/
  app.module.ts
  main.ts
  app.controller.ts                 # GET /health

  modules/
    admin/
      controllers/admin.controller.ts
      services/admin.service.ts     # orchestration
      dto/*
    parser/
      services/product-page-parser.service.ts
      services/review-page-parser.service.ts
    catalog/
      repositories/catalog-metadata.repository.ts
      repositories/ingestion-run.repository.ts
    reviews/
      repositories/review-document.repository.ts

  infrastructure/
    filesystem/local-snapshot-source.service.ts
    normalization/normalization.service.ts
    hashing/hashing.service.ts
    persistence/postgres/postgres-prisma.module.ts
    persistence/mongo/mongo-prisma.module.ts

  common/
    types/*
    constants/prisma-tokens.ts
    utils/text.util.ts
```

## Dependency Direction

`Controller -> AdminService -> source/parser/repositories -> Prisma clients -> DBs`

Layering is clean:

- controller: HTTP contract + DTO
- service: orchestration/business flow
- repositories: persistence operations only
- infrastructure services: snapshot IO, normalization, hashing, Prisma wiring

## Design Strengths

- explicit dual-DB boundaries
- idempotent review write algorithm
- no fake cross-DB ACID claim
- ingestion run state machine (`PENDING/COMPLETED/FAILED`)
- singleton Prisma client per DB (MVP-friendly)

## Remaining Tradeoffs

- sync HTTP-triggered ingestion (no queue)
- no retry/backoff policies in application flow
- no outbox/event stream for external sync

## Vertical Analysis (End-to-End Runtime Flow)

Two entry points:

- `POST /admin/import/product`
- `POST /admin/import/snapshots`

Both go through `AdminService`.

## Boot Phase

1. `main.ts` creates Nest app and global `ValidationPipe`.
2. `AppModule` imports `AdminModule`.
3. `AdminModule` wires filesystem/parser/catalog/reviews modules.
4. Global Prisma modules expose tokens:
   - `PG_PRISMA_WRITE`, `PG_PRISMA_READ`
   - `MONGO_PRISMA_WRITE`, `MONGO_PRISMA_READ`
5. For MVP, read/write tokens point to one singleton client per DB.

## Import By ASIN (`POST /admin/import/product`)

1. `AdminController.importByProduct()` validates DTO and calls:
   - `AdminService.importByAsin(externalProductId)`
2. `LocalSnapshotSourceService.loadImportSourceByAsin()`:
   - scans snapshot folders
   - picks product snapshot by ASIN patterns
   - collects review snapshots by ASIN
   - if no review pages found, falls back to product page snapshot
3. `ProductPageParserService.parse()` extracts:
   - ASIN, title/titleRaw, slug, url, ratingAvg, reviewsCount, categories, brand, seller
4. `AdminService` normalizes/validates ASIN and creates ingestion run:
   - `IngestionRunRepository.createPendingRun(ASIN)`
5. `CatalogMetadataRepository.upsertProductMetadata()`:
   - transaction in PostgreSQL
   - upsert brand/seller/product
   - replace product-category links
6. `ReviewPageParserService.parse()` for each review snapshot:
   - extracts externalReviewId/rating/author/title/body/date
   - normalizes review fields
   - computes `contentHash`
7. `AdminService.dedupeReviews()` keeps last review per key:
   - `(externalProductId, externalReviewId)`
8. `ReviewDocumentRepository.bulkUpsertReviews()` in MongoDB:
   - batches reviews
   - finds existing docs by compound key
   - `insert` if new
   - `unchanged` if same hash
   - `update` if hash changed
9. `CatalogMetadataRepository.updateLatestReviewedAtSeen()`:
   - sets watermark only if new max review date is greater
10. `IngestionRunRepository.markCompleted()` writes counters:
   - found/inserted/updated/unchanged
11. API returns `ImportResultDto` payload.

## Import By Paths (`POST /admin/import/snapshots`)

Same pipeline, only source resolution differs:

- `LocalSnapshotSourceService.loadImportSourceByPaths()`
- explicit file paths are used instead of discovery-by-ASIN.

## Failure Path (Mongo or any downstream error)

If any error occurs after run creation:

1. catch in `AdminService.executeResolvedSource()`
2. `IngestionRunRepository.markFailed(runId, error)`
3. error is rethrown to HTTP layer

Result:

- PostgreSQL reflects failed run state
- rerun remains safe due idempotent Mongo merge semantics

## SQL Data Model

```mermaid
erDiagram
  products ||--o{ product_categories : classified_as
  categories ||--o{ product_categories : contains
  brands ||--o{ products : brand_of
  sellers ||--o{ products : sold_by

  products {
    uuid id PK
    string external_product_id UK
    string product_url
    string title
    string title_raw
    string slug
    float rating_avg
    int reviews_count
    datetime latest_reviewed_at_seen
    uuid brand_id FK
    uuid seller_id FK
    datetime created_at
    datetime updated_at
  }

  ingestion_runs {
    uuid id PK
    string external_product_id
    enum status
    datetime started_at
    datetime finished_at
    int reviews_found
    int reviews_inserted
    int reviews_updated
    int reviews_unchanged
    string error_message
    datetime created_at
  }
```

Key indexes/constraints:

- `UNIQUE(products.external_product_id)`
- `UNIQUE(categories.slug)`
- `UNIQUE(product_categories.product_id, product_categories.category_id)`
- `INDEX(ingestion_runs.external_product_id, started_at DESC)`

## Mongo Document Model

```mermaid
flowchart TD
  Review[reviews document]
  Review --> A[externalProductId]
  Review --> B[externalReviewId]
  Review --> C[rating]
  Review --> D[authorName]
  Review --> E[title]
  Review --> F[body]
  Review --> G[reviewedAt]
  Review --> H[contentHash]
  Review --> I[sourcePayload]
  Review --> J[createdAt]
  Review --> K[updatedAt]
```

Indexes:

- `UNIQUE(externalProductId, externalReviewId)`
- `INDEX(externalProductId, reviewedAt DESC)`
- `INDEX(externalProductId, rating)`

## Sequence Diagram

```mermaid
sequenceDiagram
  participant API as AdminController
  participant Service as AdminService
  participant Source as LocalSnapshotSourceService
  participant ProductParser as ProductPageParserService
  participant ReviewParser as ReviewPageParserService
  participant PGMeta as CatalogMetadataRepository
  participant PGRun as IngestionRunRepository
  participant MongoRepo as ReviewDocumentRepository

  API->>Service: POST /admin/import/product
  Service->>Source: loadImportSourceByAsin()
  Service->>ProductParser: parse(productHtml)
  Service->>PGRun: createPendingRun()
  Service->>PGMeta: upsertProductMetadata()
  Service->>ReviewParser: parse(reviewHtml...)
  Service->>MongoRepo: bulkUpsertReviews()
  Service->>PGMeta: updateLatestReviewedAtSeen()
  Service->>PGRun: markCompleted()

  alt failure in downstream write
    Service->>PGRun: markFailed()
    Service-->>API: throw error
  end
```

## With More Time

- queue/background workers
- retry policy with backoff
- outbox/event-driven synchronization
- richer normalization rules
- batch ingestion by category/source pack
- read-side API and pagination
