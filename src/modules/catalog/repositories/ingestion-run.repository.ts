import { Inject, Injectable } from '@nestjs/common';

import type { ReviewWriteCounters } from '../../../common/types/ingestion.types';
import { PG_PRISMA_WRITE } from '../../../common/constants/prisma-tokens';
import { PrismaClient as PostgresPrismaClient } from '../../../infrastructure/persistence/postgres/generated/client';

@Injectable()
export class IngestionRunRepository {
  constructor(
    @Inject(PG_PRISMA_WRITE)
    private readonly prisma: PostgresPrismaClient,
  ) {}

  /**
   * Creates new ingestion run entry in pending state.
   * Establishes orchestration record before downstream writes begin.
   * @param externalProductId {string} Product ASIN used for run tracking
   * @returns {Promise<{ id: string }>} Created run identifier
   */
  async createPendingRun(externalProductId: string): Promise<{ id: string }> {
    return this.prisma.ingestionRun.create({
      data: {
        externalProductId,
        status: 'PENDING',
      },
      select: {
        id: true,
      },
    });
  }

  /**
   * Marks ingestion run as successfully completed and stores review counters.
   * Persists completion timestamp and write summary.
   * @param runId {string} Ingestion run identifier
   * @param counters {ReviewWriteCounters} Review write counters collected during import
   * @returns {Promise<void>} Promise resolved after run update
   */
  async markCompleted(
    runId: string,
    counters: ReviewWriteCounters,
  ): Promise<void> {
    await this.prisma.ingestionRun.update({
      where: {
        id: runId,
      },
      data: {
        status: 'COMPLETED',
        finishedAt: new Date(),
        reviewsFound: counters.found,
        reviewsInserted: counters.inserted,
        reviewsUpdated: counters.updated,
        reviewsUnchanged: counters.unchanged,
      },
    });
  }

  /**
   * Marks ingestion run as failed and stores error message.
   * Persists completion timestamp and truncated failure reason.
   * @param runId {string} Ingestion run identifier
   * @param error {unknown} Thrown error from ingestion flow
   * @returns {Promise<void>} Promise resolved after run update
   */
  async markFailed(runId: string, error: unknown): Promise<void> {
    await this.prisma.ingestionRun.update({
      where: {
        id: runId,
      },
      data: {
        status: 'FAILED',
        finishedAt: new Date(),
        errorMessage: this.toErrorMessage(error),
      },
    });
  }

  /**
   * Converts arbitrary thrown value into persistable error message.
   * Caps stored length to avoid oversized database values.
   * @param error {unknown} Thrown runtime error
   * @returns {string} Truncated error message
   */
  private toErrorMessage(error: unknown): string {
    if (error instanceof Error) {
      return error.message.slice(0, 5000);
    }

    return String(error).slice(0, 5000);
  }
}
