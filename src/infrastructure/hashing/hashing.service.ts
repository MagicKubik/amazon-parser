import { createHash } from 'node:crypto';

import { Injectable } from '@nestjs/common';

interface ReviewHashInput {
  externalReviewId: string;
  rating: number;
  title: string | null;
  body: string;
  reviewedAt: Date;
}

@Injectable()
export class HashingService {
  /**
   * Calculates SHA-256 hash for arbitrary text input.
   * Used for snapshot checksums and review content hashes.
   * @param value {string} Source text to hash
   * @returns {string} Hex-encoded SHA-256 digest
   */
  hashText(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  /**
   * Builds deterministic hash for review content fields.
   * Separates stable review identity from change detection payload.
   * @param input {ReviewHashInput} Normalized review fields included in hash
   * @returns {string} Hex-encoded content hash
   */
  hashReviewContent(input: ReviewHashInput): string {
    return this.hashText(
      JSON.stringify({
        externalReviewId: input.externalReviewId,
        rating: input.rating,
        title: input.title,
        body: input.body,
        reviewedAt: input.reviewedAt.toISOString(),
      }),
    );
  }
}
