import { Injectable } from '@nestjs/common';

import { normalizeText, slugify } from '../../common/utils/text.util';

@Injectable()
export class NormalizationService {
  private readonly monthIndexes = new Map<string, number>([
    ['january', 0],
    ['february', 1],
    ['march', 2],
    ['april', 3],
    ['may', 4],
    ['june', 5],
    ['july', 6],
    ['august', 7],
    ['september', 8],
    ['october', 9],
    ['november', 10],
    ['december', 11],
  ]);

  /**
   * Normalizes product title extracted from snapshot HTML.
   * Collapses whitespace and decodes HTML entities.
   * @param rawTitle {string} Raw product title text
   * @returns {string} Normalized product title
   */
  normalizeTitle(rawTitle: string): string {
    return normalizeText(rawTitle);
  }

  /**
   * Normalizes category label extracted from breadcrumbs.
   * Preserves readable category name while cleaning formatting.
   * @param rawCategory {string} Raw category text
   * @returns {string} Normalized category label
   */
  normalizeCategory(rawCategory: string): string {
    return normalizeText(rawCategory);
  }

  /**
   * Normalizes review title and strips Amazon star prefix when present.
   * Keeps only meaningful human-authored title text.
   * @param rawTitle {string} Raw review title text
   * @returns {string} Normalized review title
   */
  normalizeReviewTitle(rawTitle: string): string {
    return normalizeText(rawTitle).replace(
      /^[0-9]+(?:\.[0-9]+)?\s+out of 5 stars\s*/i,
      '',
    );
  }

  /**
   * Normalizes review body text.
   * Removes formatting noise and collapses whitespace.
   * @param rawBody {string} Raw review body text
   * @returns {string} Normalized review body
   */
  normalizeReviewBody(rawBody: string): string {
    return normalizeText(rawBody);
  }

  /**
   * Extracts normalized brand name from Amazon-specific byline text.
   * Removes surrounding store and prefix noise.
   * @param rawBrand {string | null | undefined} Raw brand text
   * @returns {string | null} Normalized brand or null
   */
  normalizeBrand(rawBrand: string | null | undefined): string | null {
    const normalized = normalizeText(rawBrand)
      .replace(/^visit the\s+/i, '')
      .replace(/\s+store$/i, '')
      .replace(/^brand:\s*/i, '');

    return normalized || null;
  }

  /**
   * Extracts normalized seller name from merchant information text.
   * Supports common Amazon phrases such as `Sold by` and `Ships from and sold by`.
   * @param rawSeller {string | null | undefined} Raw seller text
   * @returns {string | null} Normalized seller or null
   */
  normalizeSeller(rawSeller: string | null | undefined): string | null {
    const normalized = normalizeText(rawSeller);
    if (!normalized) {
      return null;
    }

    const soldByMatch = normalized.match(/sold by\s+([^.;]+)/i);
    if (soldByMatch?.[1]) {
      return normalizeText(soldByMatch[1]) || null;
    }

    const shipsFromAndSoldByMatch = normalized.match(
      /ships from and sold by\s+([^.;]+)/i,
    );
    if (shipsFromAndSoldByMatch?.[1]) {
      return normalizeText(shipsFromAndSoldByMatch[1]) || null;
    }

    return normalized;
  }

  /**
   * Converts arbitrary value into normalized slug form.
   * Returns null when source value cannot produce a slug.
   * @param value {string | null | undefined} Raw slug source
   * @returns {string | null} Normalized slug or null
   */
  normalizeSlug(value: string | null | undefined): string | null {
    const normalized = slugify(value);
    return normalized || null;
  }

  /**
   * Parses review date text from Amazon snapshot into a Date instance.
   * Supports canonical English month format and falls back to native Date parsing.
   * @param rawReviewedAt {string} Raw review date label
   * @returns {Date} Parsed review date
   */
  parseReviewDate(rawReviewedAt: string): Date {
    const normalized = normalizeText(rawReviewedAt);
    const onIndex = normalized.toLowerCase().lastIndexOf(' on ');
    const candidate = onIndex >= 0 ? normalized.slice(onIndex + 4) : normalized;
    const directMatch = candidate.match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/);

    if (directMatch) {
      const month = this.monthIndexes.get(directMatch[1].toLowerCase());
      const day = Number.parseInt(directMatch[2], 10);
      const year = Number.parseInt(directMatch[3], 10);

      if (month !== undefined) {
        return new Date(Date.UTC(year, month, day, 0, 0, 0, 0));
      }
    }

    const fallback = new Date(candidate);
    if (!Number.isNaN(fallback.getTime())) {
      return fallback;
    }

    throw new Error(`Unable to parse review date: ${rawReviewedAt}`);
  }
}
