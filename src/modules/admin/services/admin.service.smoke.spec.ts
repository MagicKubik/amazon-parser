import type { ReviewWriteCounters } from '../../../common/types/ingestion.types';
import type { ParsedProduct } from '../../../common/types/parser.types';
import { LocalSnapshotSourceService } from '../../../infrastructure/filesystem/local-snapshot-source.service';
import { HashingService } from '../../../infrastructure/hashing/hashing.service';
import { AppLogger } from '../../../infrastructure/logging/app-logger.service';
import { NormalizationService } from '../../../infrastructure/normalization/normalization.service';
import { ProductPageParserService } from '../../parser/services/product-page-parser.service';
import { ReviewPageParserService } from '../../parser/services/review-page-parser.service';
import { AdminService } from './admin.service';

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
  readonly completed: Array<{ id: string; counters: ReviewWriteCounters }> = [];
  readonly failed: string[] = [];

  createPendingRun(): Promise<{ id: string }> {
    this.sequence += 1;
    return Promise.resolve({ id: `run-${this.sequence}` });
  }

  markCompleted(runId: string, counters: ReviewWriteCounters): Promise<void> {
    this.completed.push({ id: runId, counters });
    return Promise.resolve();
  }

  markFailed(runId: string): Promise<void> {
    this.failed.push(runId);
    return Promise.resolve();
  }
}

class InMemoryReviewDocumentRepository {
  readonly documents = new Map<string, { contentHash: string }>();

  bulkUpsertReviews(
    reviews: Array<{
      externalProductId: string;
      externalReviewId: string;
      contentHash: string;
      reviewedAt: Date;
    }>,
  ): Promise<ReviewWriteCounters> {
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

describe('AdminService smoke', () => {
  const normalizationService = new NormalizationService();
  const snapshotSource = new LocalSnapshotSourceService(new HashingService());
  const productPageParser = new ProductPageParserService(normalizationService);
  const reviewPageParser = new ReviewPageParserService(
    new HashingService(),
    normalizationService,
  );
  const catalogMetadataRepository = new InMemoryCatalogMetadataRepository();
  const ingestionRunRepository = new InMemoryIngestionRunRepository();
  const reviewDocumentRepository = new InMemoryReviewDocumentRepository();
  const logger = new AppLogger();
  const service = new AdminService(
    snapshotSource,
    productPageParser,
    reviewPageParser,
    catalogMetadataRepository as never,
    ingestionRunRepository as never,
    reviewDocumentRepository as never,
    logger,
  );

  it('imports the same snapshot twice without creating duplicates', async () => {
    const first = await service.importByAsin('B0BS1QCFHX');
    const second = await service.importByAsin('B0BS1QCFHX');

    expect(first.inserted).toBeGreaterThan(0);
    expect(second.inserted).toBe(0);
    expect(second.unchanged).toBeGreaterThan(0);
    expect(reviewDocumentRepository.documents.size).toBeGreaterThan(0);
    expect(
      catalogMetadataRepository.products.get('B0BS1QCFHX')
        ?.latestReviewedAtSeen,
    ).toBeInstanceOf(Date);
  });
});
