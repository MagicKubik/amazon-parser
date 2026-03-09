import { BadRequestException, Injectable } from '@nestjs/common';

import type { ImportProductSnapshotsResult } from '../../../common/types/ingestion.types';
import type { ParsedReview } from '../../../common/types/parser.types';
import type { SnapshotImportSource } from '../../../common/types/snapshot.types';
import { LocalSnapshotSourceService } from '../../../infrastructure/filesystem/local-snapshot-source.service';
import { AppLogger } from '../../../infrastructure/logging/app-logger.service';
import { CatalogMetadataRepository } from '../../catalog/repositories/catalog-metadata.repository';
import { IngestionRunRepository } from '../../catalog/repositories/ingestion-run.repository';
import { ProductPageParserService } from '../../parser/services/product-page-parser.service';
import { ReviewPageParserService } from '../../parser/services/review-page-parser.service';
import { ReviewDocumentRepository } from '../../reviews/repositories/review-document.repository';

interface ExecuteByPathsInput {
  productSnapshotPath: string;
  reviewSnapshotPaths?: string[];
  externalProductId?: string;
}

@Injectable()
export class AdminService {
  constructor(
    private readonly snapshotSource: LocalSnapshotSourceService,
    private readonly productPageParser: ProductPageParserService,
    private readonly reviewPageParser: ReviewPageParserService,
    private readonly catalogMetadataRepository: CatalogMetadataRepository,
    private readonly ingestionRunRepository: IngestionRunRepository,
    private readonly reviewDocumentRepository: ReviewDocumentRepository,
    private readonly logger: AppLogger,
  ) {}

  /**
   * Starts import pipeline for a product using its external ASIN identifier.
   * Resolves snapshot source (product page + review pages) and executes ingestion.
   * @param externalProductId {string} Amazon product ASIN
   * @returns {Promise<ImportProductSnapshotsResult>} Result of processed snapshots
   */
  async importByAsin(
    externalProductId: string,
  ): Promise<ImportProductSnapshotsResult> {
    const source =
      await this.snapshotSource.loadImportSourceByAsin(externalProductId);

    return this.executeResolvedSource(source);
  }

  /**
   * Starts import pipeline using explicit snapshot file paths.
   * Loads provided snapshots and forwards resolved source into ingestion flow.
   * @param input {ExecuteByPathsInput} Snapshot path payload
   * @returns {Promise<ImportProductSnapshotsResult>} Result of processed snapshots
   */
  async importBySnapshotPaths(
    input: ExecuteByPathsInput,
  ): Promise<ImportProductSnapshotsResult> {
    const source = await this.snapshotSource.loadImportSourceByPaths(input);
    return this.executeResolvedSource(source);
  }

  /**
   * Executes core ingestion flow for an already resolved snapshot source.
   * Parses product data, merges reviews, updates metadata, and finalizes run status.
   * @param source {SnapshotImportSource} Resolved product and review snapshot payload
   * @returns {Promise<ImportProductSnapshotsResult>} Final ingestion result
   */
  private async executeResolvedSource(
    source: SnapshotImportSource,
  ): Promise<ImportProductSnapshotsResult> {
    const parsedProduct = this.productPageParser.parse(
      source.productSnapshot.html,
      null,
      source.externalProductId,
    );

    const externalProductId =
      source.externalProductId ?? parsedProduct.externalProductId;

    if (!externalProductId) {
      throw new BadRequestException(
        'Unable to resolve externalProductId (ASIN) from the provided snapshots.',
      );
    }

    const normalizedExternalProductId = externalProductId.toUpperCase();
    const run = await this.ingestionRunRepository.createPendingRun(
      normalizedExternalProductId,
    );

    try {
      if (
        parsedProduct.externalProductId &&
        parsedProduct.externalProductId !== normalizedExternalProductId
      ) {
        this.logger.warn(
          `Requested ASIN ${normalizedExternalProductId} differs from parsed ${parsedProduct.externalProductId}. Requested value will be used.`,
        );
      }

      const product = {
        ...parsedProduct,
        externalProductId: normalizedExternalProductId,
      };

      await this.catalogMetadataRepository.upsertProductMetadata(product);

      const parsedReviews = this.dedupeReviews(
        source.reviewSnapshots
          .sort(
            (left, right) =>
              left.descriptor.capturedAt.getTime() -
              right.descriptor.capturedAt.getTime(),
          )
          .flatMap((reviewSnapshot) =>
            this.reviewPageParser.parse(
              reviewSnapshot.html,
              normalizedExternalProductId,
              reviewSnapshot.descriptor.path,
            ),
          ),
      );

      const reviewCounters =
        await this.reviewDocumentRepository.bulkUpsertReviews(parsedReviews);

      await this.catalogMetadataRepository.updateLatestReviewedAtSeen(
        normalizedExternalProductId,
        reviewCounters.latestReviewedAt,
      );

      await this.ingestionRunRepository.markCompleted(run.id, reviewCounters);

      return {
        runId: run.id,
        externalProductId: normalizedExternalProductId,
        status: 'COMPLETED',
        productSnapshotPath: source.productSnapshot.descriptor.path,
        reviewSnapshotPaths: source.reviewSnapshots.map(
          (snapshot) => snapshot.descriptor.path,
        ),
        ...reviewCounters,
      };
    } catch (error) {
      await this.ingestionRunRepository.markFailed(run.id, error);
      throw error;
    }
  }

  /**
   * Removes duplicate reviews within a single import batch by composite identity.
   * Keeps the last encountered review for each product-review pair.
   * @param reviews {ParsedReview[]} Parsed review batch
   * @returns {ParsedReview[]} Deduplicated review list
   */
  private dedupeReviews(reviews: ParsedReview[]): ParsedReview[] {
    const reviewsByKey = new Map<string, ParsedReview>();
    for (const review of reviews) {
      const key = `${review.externalProductId}::${review.externalReviewId}`;
      reviewsByKey.set(key, review);
    }

    return [...reviewsByKey.values()];
  }
}
