import { HashingService } from './hashing.service';

describe('HashingService', () => {
  const service = new HashingService();

  it('returns stable hash for the same review payload', () => {
    const payload = {
      externalReviewId: 'R1',
      rating: 5,
      title: 'Great',
      body: 'Works well',
      reviewedAt: new Date('2026-01-01T00:00:00.000Z'),
    };

    expect(service.hashReviewContent(payload)).toBe(
      service.hashReviewContent(payload),
    );
  });

  it('changes hash when review body changes', () => {
    const base = {
      externalReviewId: 'R2',
      rating: 4,
      title: 'Good',
      reviewedAt: new Date('2026-01-01T00:00:00.000Z'),
    };

    expect(
      service.hashReviewContent({
        ...base,
        body: 'Original body',
      }),
    ).not.toBe(
      service.hashReviewContent({
        ...base,
        body: 'Updated body',
      }),
    );
  });
});
