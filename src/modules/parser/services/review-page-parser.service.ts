import { Injectable } from '@nestjs/common';
import { load } from 'cheerio';

import type { ParsedReview } from '../../../common/types/parser.types';
import { normalizeText } from '../../../common/utils/text.util';
import { HashingService } from '../../../infrastructure/hashing/hashing.service';
import { NormalizationService } from '../../../infrastructure/normalization/normalization.service';

@Injectable()
export class ReviewPageParserService {
  constructor(
    private readonly hashingService: HashingService,
    private readonly normalizationService: NormalizationService,
  ) {}

  /**
   * Parses review listing snapshot into normalized review documents.
   * Extracts review identity, content, author, rating, review date, and content hash.
   * @param html {string} Review snapshot HTML
   * @param externalProductId {string} Product ASIN assigned to parsed reviews
   * @param sourceSnapshotPath {string} Snapshot path recorded in source payload
   * @returns {ParsedReview[]} Parsed review documents
   */
  parse(
    html: string,
    externalProductId: string,
    sourceSnapshotPath: string,
  ): ParsedReview[] {
    const $ = load(html);
    const parsedReviews: Array<ParsedReview | null> = [];

    for (const element of $(
      '[data-hook="review"], li.review, .review',
    ).toArray()) {
      const root = $(element);
      const externalReviewId = normalizeText(
        root.attr('data-review-id') ||
          root.attr('id')?.replace(/^customer_review-/, '') ||
          root
            .find('[id^="customer_review-"]')
            .first()
            .attr('id')
            ?.replace(/^customer_review-/, '') ||
          '',
      );
      if (!externalReviewId) {
        parsedReviews.push(null);
        continue;
      }

      const ratingText =
        root
          .find(
            '[data-hook="review-star-rating"], [data-hook="cmps-review-star-rating"]',
          )
          .first()
          .text() ||
        root.find('i[data-hook="review-star-rating"] span').first().text();

      const titleRaw =
        root.find('[data-hook="review-title"] span').last().text() ||
        root.find('[data-hook="review-title"]').first().text();
      const bodyRaw =
        root
          .find('[data-hook="review-body"] [data-hook="review-collapsed"]')
          .first()
          .text() ||
        root.find('[data-hook="review-body"]').first().text() ||
        root.find('.review-text-content').first().text();
      const reviewedAtText =
        root.find('[data-hook="review-date"]').first().text() || '';

      const title =
        this.normalizationService.normalizeReviewTitle(titleRaw) || null;
      const body = this.normalizationService.normalizeReviewBody(bodyRaw);
      const reviewedAt =
        this.normalizationService.parseReviewDate(reviewedAtText);
      const rating = this.extractFloat(ratingText) ?? 0;
      const authorName =
        normalizeText(root.find('.a-profile-name').first().text()) ||
        'Anonymous';
      const sourcePayload: Record<string, unknown> = {
        sourceSnapshotPath,
        ratingText: normalizeText(ratingText),
        reviewedAtText: normalizeText(reviewedAtText),
        titleRaw: normalizeText(titleRaw),
        bodyRaw: normalizeText(bodyRaw),
      };

      parsedReviews.push({
        externalProductId,
        externalReviewId,
        rating,
        authorName,
        title,
        body,
        reviewedAt,
        contentHash: this.hashingService.hashReviewContent({
          externalReviewId,
          rating,
          title,
          body,
          reviewedAt,
        }),
        sourcePayload,
      });
    }

    return parsedReviews.filter(
      (review): review is ParsedReview => review !== null,
    );
  }

  /**
   * Extracts first floating-point number from raw rating text.
   * Supports comma-based decimals by normalizing separator.
   * @param rawValue {string} Raw numeric text
   * @returns {number | null} Parsed float or null
   */
  private extractFloat(rawValue: string): number | null {
    const normalized = normalizeText(rawValue).replace(',', '.');
    const match = normalized.match(/[0-9]+(?:\.[0-9]+)?/);
    return match ? Number.parseFloat(match[0]) : null;
  }
}
