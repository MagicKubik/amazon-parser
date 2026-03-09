import { Inject, Injectable } from '@nestjs/common';

import { MONGO_PRISMA_WRITE } from '../../../common/constants/prisma-tokens';
import type { ReviewWriteCounters } from '../../../common/types/ingestion.types';
import type { ParsedReview } from '../../../common/types/parser.types';
import {
  Prisma,
  PrismaClient as MongoPrismaClient,
} from '../../../infrastructure/persistence/mongo/generated/client';

@Injectable()
export class ReviewDocumentRepository {
  constructor(
    @Inject(MONGO_PRISMA_WRITE)
    private readonly prisma: MongoPrismaClient,
  ) {}

  /**
   * Bulk merges reviews into MongoDB using identity plus content hash.
   * Inserts new documents, updates changed reviews, and skips unchanged ones.
   * @param reviews {ParsedReview[]} Parsed review batch
   * @returns {Promise<ReviewWriteCounters>} Summary of merge results
   */
  async bulkUpsertReviews(
    reviews: ParsedReview[],
  ): Promise<ReviewWriteCounters> {
    const summary: ReviewWriteCounters = {
      found: reviews.length,
      inserted: 0,
      updated: 0,
      unchanged: 0,
      latestReviewedAt: this.findLatestReviewedAt(reviews),
    };

    if (reviews.length === 0) {
      return summary;
    }

    const batchSize = 200;
    for (let start = 0; start < reviews.length; start += batchSize) {
      const batch = reviews.slice(start, start + batchSize);
      const existingDocuments = await this.prisma.review.findMany({
        where: {
          OR: batch.map((review) => ({
            externalProductId: review.externalProductId,
            externalReviewId: review.externalReviewId,
          })),
        },
      });

      const existingByKey = new Map(
        existingDocuments.map((document) => [
          this.toDocumentKey(
            document.externalProductId,
            document.externalReviewId,
          ),
          document,
        ]),
      );

      for (const review of batch) {
        const documentKey = this.toDocumentKey(
          review.externalProductId,
          review.externalReviewId,
        );
        const currentDocument = existingByKey.get(documentKey);

        if (!currentDocument) {
          await this.prisma.review.create({
            data: this.toCreateInput(review),
          });
          summary.inserted += 1;
          continue;
        }

        if (currentDocument.contentHash === review.contentHash) {
          summary.unchanged += 1;
          continue;
        }

        await this.prisma.review.update({
          where: {
            externalProductId_externalReviewId: {
              externalProductId: review.externalProductId,
              externalReviewId: review.externalReviewId,
            },
          },
          data: this.toUpdateInput(review),
        });
        summary.updated += 1;
      }
    }

    return summary;
  }

  /**
   * Maps parsed review payload into Prisma create input.
   * Adds creation and update timestamps for new review documents.
   * @param review {ParsedReview} Parsed review payload
   * @returns {Prisma.ReviewCreateInput} Prisma create input
   */
  private toCreateInput(review: ParsedReview): Prisma.ReviewCreateInput {
    return {
      externalProductId: review.externalProductId,
      externalReviewId: review.externalReviewId,
      rating: review.rating,
      authorName: review.authorName,
      title: review.title,
      body: review.body,
      reviewedAt: review.reviewedAt,
      contentHash: review.contentHash,
      sourcePayload: review.sourcePayload as Prisma.InputJsonValue,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  }

  /**
   * Maps parsed review payload into Prisma update input.
   * Refreshes mutable review fields and update timestamp.
   * @param review {ParsedReview} Parsed review payload
   * @returns {Prisma.ReviewUpdateInput} Prisma update input
   */
  private toUpdateInput(review: ParsedReview): Prisma.ReviewUpdateInput {
    return {
      rating: review.rating,
      authorName: review.authorName,
      title: review.title,
      body: review.body,
      reviewedAt: review.reviewedAt,
      contentHash: review.contentHash,
      sourcePayload: review.sourcePayload as Prisma.InputJsonValue,
      updatedAt: new Date(),
    };
  }

  /**
   * Builds composite in-memory key for review identity lookup.
   * Combines product ASIN and external review identifier.
   * @param externalProductId {string} Product ASIN
   * @param externalReviewId {string} External review identifier
   * @returns {string} Composite review key
   */
  private toDocumentKey(
    externalProductId: string,
    externalReviewId: string,
  ): string {
    return `${externalProductId}::${externalReviewId}`;
  }

  /**
   * Finds the latest review date present in a review batch.
   * Returns null for empty collections.
   * @param reviews {ParsedReview[]} Parsed review batch
   * @returns {Date | null} Latest review timestamp or null
   */
  private findLatestReviewedAt(reviews: ParsedReview[]): Date | null {
    if (reviews.length === 0) {
      return null;
    }

    return reviews.reduce<Date | null>((latest, review) => {
      return !latest || review.reviewedAt.getTime() > latest.getTime()
        ? review.reviewedAt
        : latest;
    }, null);
  }
}
