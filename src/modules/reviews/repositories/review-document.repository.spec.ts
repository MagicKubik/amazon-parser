import type { ParsedReview } from '../../../common/types/parser.types';
import { ReviewDocumentRepository } from './review-document.repository';

interface StoredReview {
  externalProductId: string;
  externalReviewId: string;
  rating: number;
  authorName: string;
  title: string | null;
  body: string;
  reviewedAt: Date;
  contentHash: string;
  sourcePayload: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

function createInMemoryClient(initialDocuments: StoredReview[] = []) {
  const store = initialDocuments;

  return {
    store,
    review: {
      findMany: jest.fn(
        (args?: {
          where?: {
            OR?: Array<{ externalProductId: string; externalReviewId: string }>;
          };
        }) => {
          const keys = args?.where?.OR ?? [];
          return Promise.resolve(
            store.filter((document) =>
              keys.some(
                (key) =>
                  key.externalProductId === document.externalProductId &&
                  key.externalReviewId === document.externalReviewId,
              ),
            ),
          );
        },
      ),
      create: jest.fn(({ data }: { data: StoredReview }) => {
        store.push(data);
        return Promise.resolve(data);
      }),
      update: jest.fn(
        ({
          where,
          data,
        }: {
          where: {
            externalProductId_externalReviewId: {
              externalProductId: string;
              externalReviewId: string;
            };
          };
          data: Partial<StoredReview>;
        }) => {
          const document = store.find(
            (item) =>
              item.externalProductId ===
                where.externalProductId_externalReviewId.externalProductId &&
              item.externalReviewId ===
                where.externalProductId_externalReviewId.externalReviewId,
          );

          if (!document) {
            throw new Error('Document not found');
          }

          Object.assign(document, data);
          return Promise.resolve(document);
        },
      ),
    },
  };
}

function createReview(overrides?: Partial<ParsedReview>): ParsedReview {
  return {
    externalProductId: 'B0BS1QCFHX',
    externalReviewId: 'R-1',
    rating: 5,
    authorName: 'Alice',
    title: 'Excellent',
    body: 'Very good headphones',
    reviewedAt: new Date('2026-03-01T00:00:00.000Z'),
    contentHash: 'hash-1',
    sourcePayload: { sourceSnapshotPath: 'snapshots/reviews/sample.html' },
    ...overrides,
  };
}

describe('ReviewDocumentRepository', () => {
  it('is idempotent for the same snapshot', async () => {
    const client = createInMemoryClient();
    const repository = new ReviewDocumentRepository(client as never);

    const first = await repository.bulkUpsertReviews([createReview()]);
    const second = await repository.bulkUpsertReviews([createReview()]);

    expect(first.inserted).toBe(1);
    expect(first.unchanged).toBe(0);
    expect(second.inserted).toBe(0);
    expect(second.unchanged).toBe(1);
    expect(client.store).toHaveLength(1);
  });

  it('updates an existing document when contentHash changes', async () => {
    const existing = createReview();
    const client = createInMemoryClient([
      {
        ...existing,
        createdAt: new Date('2026-03-01T00:00:00.000Z'),
        updatedAt: new Date('2026-03-01T00:00:00.000Z'),
      },
    ]);
    const repository = new ReviewDocumentRepository(client as never);

    const result = await repository.bulkUpsertReviews([
      createReview({
        body: 'Updated review body',
        contentHash: 'hash-2',
      }),
    ]);

    expect(result.updated).toBe(1);
    expect(client.store[0].body).toBe('Updated review body');
    expect(client.store[0].contentHash).toBe('hash-2');
  });
});
