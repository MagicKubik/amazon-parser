import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import type { ReviewWriteCounters } from '@/common/types/ingestion.types';
import type { ParsedProduct, ParsedReview } from '@/common/types/parser.types';
import { LocalSnapshotSourceService } from '@/infrastructure/filesystem/local-snapshot-source.service';
import { HashingService } from '@/infrastructure/hashing/hashing.service';
import { AppModule } from '@/app.module';
import { CatalogMetadataRepository } from '@/modules/catalog/repositories/catalog-metadata.repository';
import { IngestionRunRepository } from '@/modules/catalog/repositories/ingestion-run.repository';
import { ReviewDocumentRepository } from '@/modules/reviews/repositories/review-document.repository';

process.env.POSTGRES_URL ??=
  'postgresql://postgres:postgres@localhost:5433/amazon_parser?schema=public';
process.env.MONGO_URL ??=
  'mongodb://localhost:27017/amazon_parser?replicaSet=rs0';

class InMemoryCatalogMetadataRepository {
  readonly products = new Map<string, ParsedProduct>();

  upsertProductMetadata(parsedProduct: ParsedProduct): Promise<{ id: string }> {
    this.products.set(parsedProduct.externalProductId, parsedProduct);
    return Promise.resolve({ id: parsedProduct.externalProductId });
  }

  updateLatestReviewedAtSeen(
    externalProductId: string,
    latestReviewedAt: Date | null,
  ): Promise<void> {
    const product = this.products.get(externalProductId);
    if (product && latestReviewedAt) {
      product.latestReviewedAtSeen = latestReviewedAt;
    }

    return Promise.resolve();
  }
}

class InMemoryIngestionRunRepository {
  private sequence = 0;
  readonly statuses = new Map<string, 'PENDING' | 'COMPLETED' | 'FAILED'>();

  createPendingRun(): Promise<{ id: string }> {
    this.sequence += 1;
    const runId = `run-${this.sequence}`;
    this.statuses.set(runId, 'PENDING');
    return Promise.resolve({ id: runId });
  }

  markCompleted(runId: string, counters: ReviewWriteCounters): Promise<void> {
    void counters;
    this.statuses.set(runId, 'COMPLETED');
    return Promise.resolve();
  }

  markFailed(runId: string, error: unknown): Promise<void> {
    void error;
    this.statuses.set(runId, 'FAILED');
    return Promise.resolve();
  }

  lastStatus(): 'PENDING' | 'COMPLETED' | 'FAILED' | null {
    const keys = [...this.statuses.keys()];
    if (keys.length === 0) {
      return null;
    }

    return this.statuses.get(keys[keys.length - 1]) ?? null;
  }
}

class InMemoryReviewDocumentRepository {
  readonly shouldFail: boolean;
  readonly documents = new Map<string, { contentHash: string }>();

  constructor(shouldFail: boolean) {
    this.shouldFail = shouldFail;
  }

  bulkUpsertReviews(reviews: ParsedReview[]): Promise<ReviewWriteCounters> {
    if (this.shouldFail) {
      return Promise.reject(new Error('Mongo write timeout'));
    }

    const counters: ReviewWriteCounters = {
      found: reviews.length,
      inserted: 0,
      updated: 0,
      unchanged: 0,
      latestReviewedAt: reviews.reduce<Date | null>((latest, review) => {
        return !latest || review.reviewedAt.getTime() > latest.getTime()
          ? review.reviewedAt
          : latest;
      }, null),
    };

    for (const review of reviews) {
      const key = `${review.externalProductId}::${review.externalReviewId}`;
      const current = this.documents.get(key);

      if (!current) {
        this.documents.set(key, { contentHash: review.contentHash });
        counters.inserted += 1;
        continue;
      }

      if (current.contentHash === review.contentHash) {
        counters.unchanged += 1;
        continue;
      }

      this.documents.set(key, { contentHash: review.contentHash });
      counters.updated += 1;
    }

    return Promise.resolve(counters);
  }
}

describe('Admin import endpoints (e2e)', () => {
  const asin = 'B0BS1QCFHX';
  const snapshotSource = new LocalSnapshotSourceService(new HashingService());

  async function createApp(shouldFailMongo: boolean): Promise<{
    app: INestApplication;
    runRepository: InMemoryIngestionRunRepository;
  }> {
    const runRepository = new InMemoryIngestionRunRepository();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(CatalogMetadataRepository)
      .useValue(new InMemoryCatalogMetadataRepository())
      .overrideProvider(IngestionRunRepository)
      .useValue(runRepository)
      .overrideProvider(ReviewDocumentRepository)
      .useValue(new InMemoryReviewDocumentRepository(shouldFailMongo))
      .compile();

    const app = moduleFixture.createNestApplication();
    await app.init();

    return { app, runRepository };
  }

  it('/health (GET)', async () => {
    const { app } = await createApp(false);
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

    await request(httpServer).get('/health').expect(200).expect({
      status: 'ok',
      service: 'amazon-parser-demo',
      sourceType: 'snapshot',
    });

    await app.close();
  });

  it('POST /admin/import/product returns COMPLETED', async () => {
    const { app, runRepository } = await createApp(false);
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

    const response = await request(httpServer)
      .post('/admin/import/product')
      .send({ externalProductId: asin })
      .expect(201);

    expect(response.body).toMatchObject({
      status: 'COMPLETED',
      externalProductId: asin,
    });
    expect(runRepository.lastStatus()).toBe('COMPLETED');

    await app.close();
  });

  it('POST /admin/import/snapshots marks run FAILED when Mongo write fails', async () => {
    const { app, runRepository } = await createApp(true);
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];
    const source = await snapshotSource.loadImportSourceByAsin(asin);

    await request(httpServer)
      .post('/admin/import/snapshots')
      .send({
        externalProductId: asin,
        productSnapshotPath: source.productSnapshot.descriptor.path,
        reviewSnapshotPaths: source.reviewSnapshots.map(
          (snapshot) => snapshot.descriptor.path,
        ),
      })
      .expect(500);

    expect(runRepository.lastStatus()).toBe('FAILED');

    await app.close();
  });
});
