import { Inject, Injectable } from '@nestjs/common';

import { PG_PRISMA_WRITE } from '../../../common/constants/prisma-tokens';
import type { ParsedProduct } from '../../../common/types/parser.types';
import { slugify } from '../../../common/utils/text.util';
import {
  PrismaClient as PostgresPrismaClient,
  type Prisma,
} from '../../../infrastructure/persistence/postgres/generated/client';

type PgTransaction = Prisma.TransactionClient;

@Injectable()
export class CatalogMetadataRepository {
  constructor(
    @Inject(PG_PRISMA_WRITE)
    private readonly prisma: PostgresPrismaClient,
  ) {}

  /**
   * Upserts product metadata and related relational dimensions in PostgreSQL.
   * Rebuilds product-category links inside a single database transaction.
   * @param parsedProduct {ParsedProduct} Parsed product payload
   * @returns {Promise<{ id: string }>} Persisted product identifier
   */
  async upsertProductMetadata(
    parsedProduct: ParsedProduct,
  ): Promise<{ id: string }> {
    return this.prisma.$transaction(async (transaction) => {
      const brandId = await this.resolveBrandId(
        transaction,
        parsedProduct.brand,
      );
      const sellerId = await this.resolveSellerId(
        transaction,
        parsedProduct.seller,
      );

      const product = await transaction.product.upsert({
        where: {
          externalProductId: parsedProduct.externalProductId,
        },
        create: {
          externalProductId: parsedProduct.externalProductId,
          productUrl: parsedProduct.productUrl,
          title: parsedProduct.title,
          titleRaw: parsedProduct.titleRaw,
          slug: parsedProduct.slug,
          ratingAvg: parsedProduct.ratingAvg,
          reviewsCount: parsedProduct.reviewsCount,
          brandId,
          sellerId,
        },
        update: {
          productUrl: parsedProduct.productUrl,
          title: parsedProduct.title,
          titleRaw: parsedProduct.titleRaw,
          slug: parsedProduct.slug,
          ratingAvg: parsedProduct.ratingAvg,
          reviewsCount: parsedProduct.reviewsCount,
          brandId,
          sellerId,
        },
        select: {
          id: true,
        },
      });

      await transaction.productCategory.deleteMany({
        where: {
          productId: product.id,
        },
      });

      const categoryIds = await this.resolveCategoryIds(
        transaction,
        parsedProduct.categories,
      );

      if (categoryIds.length > 0) {
        await transaction.productCategory.createMany({
          data: categoryIds.map((categoryId) => ({
            productId: product.id,
            categoryId,
          })),
          skipDuplicates: true,
        });
      }

      return product;
    });
  }

  /**
   * Updates latest reviewed timestamp watermark for a product.
   * Only writes when incoming review date is newer than stored value.
   * @param externalProductId {string} Product ASIN used as external identity
   * @param latestReviewedAt {Date | null} Latest review date observed during ingestion
   * @returns {Promise<void>} Promise resolved after conditional update
   */
  async updateLatestReviewedAtSeen(
    externalProductId: string,
    latestReviewedAt: Date | null,
  ): Promise<void> {
    if (!latestReviewedAt) {
      return;
    }

    const existing = await this.prisma.product.findUnique({
      where: {
        externalProductId,
      },
      select: {
        latestReviewedAtSeen: true,
      },
    });

    const shouldUpdate =
      !existing?.latestReviewedAtSeen ||
      latestReviewedAt.getTime() > existing.latestReviewedAtSeen.getTime();

    if (!shouldUpdate) {
      return;
    }

    await this.prisma.product.update({
      where: {
        externalProductId,
      },
      data: {
        latestReviewedAtSeen: latestReviewedAt,
      },
    });
  }

  /**
   * Resolves brand identifier by upserting brand dimension record.
   * Returns null when brand is absent in parsed payload.
   * @param transaction {PgTransaction} Active Prisma transaction client
   * @param brandName {string | null} Normalized brand name
   * @returns {Promise<string | null>} Resolved brand identifier or null
   */
  private async resolveBrandId(
    transaction: PgTransaction,
    brandName: string | null,
  ): Promise<string | null> {
    if (!brandName) {
      return null;
    }

    const brand = await transaction.brand.upsert({
      where: {
        name: brandName,
      },
      update: {
        name: brandName,
      },
      create: {
        name: brandName,
      },
      select: {
        id: true,
      },
    });

    return brand.id;
  }

  /**
   * Resolves seller identifier by upserting seller dimension record.
   * Returns null when seller is absent in parsed payload.
   * @param transaction {PgTransaction} Active Prisma transaction client
   * @param sellerName {string | null} Normalized seller name
   * @returns {Promise<string | null>} Resolved seller identifier or null
   */
  private async resolveSellerId(
    transaction: PgTransaction,
    sellerName: string | null,
  ): Promise<string | null> {
    if (!sellerName) {
      return null;
    }

    const seller = await transaction.seller.upsert({
      where: {
        name: sellerName,
      },
      update: {
        name: sellerName,
      },
      create: {
        name: sellerName,
      },
      select: {
        id: true,
      },
    });

    return seller.id;
  }

  /**
   * Resolves category identifiers by upserting category dimension records.
   * Deduplicates incoming category names and skips empty slugs.
   * @param transaction {PgTransaction} Active Prisma transaction client
   * @param categories {string[]} Normalized category names
   * @returns {Promise<string[]>} Resolved category identifiers
   */
  private async resolveCategoryIds(
    transaction: PgTransaction,
    categories: string[],
  ): Promise<string[]> {
    const categoryIds: string[] = [];

    for (const categoryName of new Set(categories)) {
      const slug = slugify(categoryName);
      if (!slug) {
        continue;
      }

      const category = await transaction.category.upsert({
        where: {
          slug,
        },
        update: {
          name: categoryName,
        },
        create: {
          name: categoryName,
          slug,
        },
        select: {
          id: true,
        },
      });

      categoryIds.push(category.id);
    }

    return categoryIds;
  }
}
