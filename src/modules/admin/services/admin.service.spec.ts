import { BadRequestException } from '@nestjs/common';

import type { SnapshotImportSource } from '../../../common/types/snapshot.types';
import { LocalSnapshotSourceService } from '../../../infrastructure/filesystem/local-snapshot-source.service';
import { AppLogger } from '../../../infrastructure/logging/app-logger.service';
import { CatalogMetadataRepository } from '../../catalog/repositories/catalog-metadata.repository';
import { IngestionRunRepository } from '../../catalog/repositories/ingestion-run.repository';
import { ProductPageParserService } from '../../parser/services/product-page-parser.service';
import { ReviewPageParserService } from '../../parser/services/review-page-parser.service';
import { ReviewDocumentRepository } from '../../reviews/repositories/review-document.repository';
import { AdminService } from './admin.service';

describe('AdminService', () => {
  const snapshotSource = {
    loadImportSourceByAsin: jest.fn(),
    loadImportSourceByPaths: jest.fn(),
  } as unknown as LocalSnapshotSourceService;

  const productPageParser = {
    parse: jest.fn().mockReturnValue({
      externalProductId: 'B0BS1QCFHX',
      productUrl: 'https://www.amazon.com/dp/B0BS1QCFHX',
      title: 'Sony WH-CH720N',
      titleRaw: 'Sony WH-CH720N',
      slug: 'sony-wh-ch720n',
      ratingAvg: 4.4,
      reviewsCount: 14593,
      categories: ['Electronics'],
      brand: 'Sony',
      seller: 'Amazon.com',
    }),
  } as unknown as ProductPageParserService;

  const reviewPageParser = {
    parse: jest.fn().mockReturnValue([
      {
        externalProductId: 'B0BS1QCFHX',
        externalReviewId: 'R-1',
        rating: 5,
        authorName: 'Alice',
        title: 'Great',
        body: 'Great sound',
        reviewedAt: new Date('2026-03-01T00:00:00.000Z'),
        contentHash: 'hash-1',
        sourcePayload: { sourceSnapshotPath: 'snapshots/reviews/a.html' },
      },
    ]),
  } as unknown as ReviewPageParserService;

  const catalogMetadataRepository = {
    upsertProductMetadata: jest.fn().mockResolvedValue({ id: 'product-id' }),
    updateLatestReviewedAtSeen: jest.fn().mockResolvedValue(undefined),
  } as unknown as CatalogMetadataRepository;

  const createPendingRunMock = jest.fn().mockResolvedValue({ id: 'run-1' });
  const markCompletedMock = jest.fn().mockResolvedValue(undefined);
  const markFailedMock = jest.fn().mockResolvedValue(undefined);
  const ingestionRunRepository = {
    createPendingRun: createPendingRunMock,
    markCompleted: markCompletedMock,
    markFailed: markFailedMock,
  } as unknown as IngestionRunRepository;

  const reviewDocumentRepository = {
    bulkUpsertReviews: jest.fn(),
  } as unknown as ReviewDocumentRepository;

  const logger = {
    warn: jest.fn(),
    log: jest.fn(),
    error: jest.fn(),
  } as unknown as AppLogger;

  const service = new AdminService(
    snapshotSource,
    productPageParser,
    reviewPageParser,
    catalogMetadataRepository,
    ingestionRunRepository,
    reviewDocumentRepository,
    logger,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    (snapshotSource.loadImportSourceByAsin as jest.Mock).mockResolvedValue({
      externalProductId: 'B0BS1QCFHX',
      productSnapshot: {
        descriptor: {
          path: 'snapshots/product/B0BS1QCFHX.html',
          checksum: 'checksum-1',
          capturedAt: new Date('2026-03-01T10:00:00.000Z'),
        },
        html: '<html></html>',
      },
      reviewSnapshots: [
        {
          descriptor: {
            path: 'snapshots/reviews/B0BS1QCFHX-page-1.html',
            checksum: 'checksum-2',
            capturedAt: new Date('2026-03-01T10:01:00.000Z'),
          },
          html: '<html></html>',
        },
      ],
    } satisfies SnapshotImportSource);
  });

  it('marks ingestion_run as FAILED when Mongo write fails', async () => {
    (reviewDocumentRepository.bulkUpsertReviews as jest.Mock).mockRejectedValue(
      new Error('Mongo write timeout'),
    );

    await expect(service.importByAsin('B0BS1QCFHX')).rejects.toThrow(
      'Mongo write timeout',
    );

    expect(createPendingRunMock).toHaveBeenCalledWith('B0BS1QCFHX');
    expect(markFailedMock).toHaveBeenCalledWith('run-1', expect.any(Error));
  });

  it('fails when ASIN cannot be resolved from snapshots', async () => {
    (snapshotSource.loadImportSourceByAsin as jest.Mock).mockResolvedValue({
      externalProductId: null,
      productSnapshot: {
        descriptor: {
          path: 'snapshots/product/unknown.html',
          checksum: 'checksum-1',
          capturedAt: new Date('2026-03-01T10:00:00.000Z'),
        },
        html: '<html></html>',
      },
      reviewSnapshots: [],
    } satisfies SnapshotImportSource);
    (productPageParser.parse as jest.Mock).mockReturnValueOnce({
      externalProductId: '',
      productUrl: null,
      title: 'Unknown',
      titleRaw: 'Unknown',
      slug: 'unknown',
      ratingAvg: null,
      reviewsCount: null,
      categories: [],
      brand: null,
      seller: null,
    });

    await expect(service.importByAsin('B0BS1QCFHX')).rejects.toThrow(
      BadRequestException,
    );
  });
});
