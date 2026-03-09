export interface ParsedProduct {
  externalProductId: string;
  productUrl: string | null;
  title: string;
  titleRaw: string;
  slug: string | null;
  ratingAvg: number | null;
  reviewsCount: number | null;
  latestReviewedAtSeen?: Date | null;
  categories: string[];
  brand: string | null;
  seller: string | null;
}

export interface ParsedReview {
  externalProductId: string;
  externalReviewId: string;
  rating: number;
  authorName: string;
  title: string | null;
  body: string;
  reviewedAt: Date;
  contentHash: string;
  sourcePayload: Record<string, unknown>;
}
