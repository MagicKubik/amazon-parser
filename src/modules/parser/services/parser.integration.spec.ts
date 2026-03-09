import { HashingService } from '../../../infrastructure/hashing/hashing.service';
import { LocalSnapshotSourceService } from '../../../infrastructure/filesystem/local-snapshot-source.service';
import { NormalizationService } from '../../../infrastructure/normalization/normalization.service';
import { ProductPageParserService } from './product-page-parser.service';
import { ReviewPageParserService } from './review-page-parser.service';

describe('Parser services', () => {
  const snapshotSource = new LocalSnapshotSourceService(new HashingService());
  const normalizationService = new NormalizationService();
  const productParser = new ProductPageParserService(normalizationService);
  const reviewParser = new ReviewPageParserService(
    new HashingService(),
    normalizationService,
  );

  it('parses product snapshot', async () => {
    const source = await snapshotSource.loadImportSourceByAsin('B0BS1QCFHX');
    const parsed = productParser.parse(source.productSnapshot.html, null, null);

    expect(parsed.externalProductId).toBe('B0BS1QCFHX');
    expect(parsed.title).toContain('Sony WH-CH720N');
    expect(parsed.categories.length).toBeGreaterThan(0);
    expect(parsed.brand).toBe('Sony');
  });

  it('parses review snapshot with normalized fields and content hash', async () => {
    const source = await snapshotSource.loadImportSourceByAsin('B0BS1QCFHX');
    const parsed = reviewParser.parse(
      source.reviewSnapshots[0].html,
      'B0BS1QCFHX',
      source.reviewSnapshots[0].descriptor.path,
    );

    expect(parsed.length).toBeGreaterThan(0);
    expect(parsed[0].externalReviewId.length).toBeGreaterThan(0);
    expect(parsed[0].rating).toBeGreaterThan(0);
    expect(parsed[0].contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(parsed[0].reviewedAt.toISOString()).toContain('T00:00:00.000Z');
  });
});
