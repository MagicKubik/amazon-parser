import { Injectable } from '@nestjs/common';
import { load } from 'cheerio';

import type { ParsedProduct } from '../../../common/types/parser.types';
import { normalizeText } from '../../../common/utils/text.util';
import { NormalizationService } from '../../../infrastructure/normalization/normalization.service';

@Injectable()
export class ProductPageParserService {
  constructor(private readonly normalizationService: NormalizationService) {}

  /**
   * Parses product page snapshot into normalized product metadata.
   * Extracts identity, descriptive fields, breadcrumbs, brand, seller, and rating metrics.
   * @param html {string} Product snapshot HTML
   * @param sourceUrl {string | null} Optional source URL override
   * @param fallbackAsin {string | null} Optional ASIN fallback from upstream resolution
   * @returns {ParsedProduct} Parsed and normalized product payload
   */
  parse(
    html: string,
    sourceUrl: string | null,
    fallbackAsin: string | null,
  ): ParsedProduct {
    const $ = load(html);
    const canonicalUrl =
      $('link[rel="canonical"]').attr('href') ??
      $('meta[property="og:url"]').attr('content') ??
      sourceUrl ??
      this.extractSavedFromUrl(html);

    const externalProductId =
      $('meta[name="asin"]').attr('content') ??
      $('#asin').attr('value') ??
      $('[name="asin"]').attr('value') ??
      $('[data-asin]').first().attr('data-asin') ??
      this.extractAsinFromUrl(canonicalUrl) ??
      fallbackAsin ??
      this.extractAsinFromHtml(html) ??
      '';

    const titleRaw =
      $('#productTitle').first().text() ||
      $('h1#title span').first().text() ||
      $('title').first().text() ||
      '';

    const categories = new Set<string>();
    $(
      '#wayfinding-breadcrumbs_feature_div li, #wayfinding-breadcrumbs_container li',
    ).each((_, element) => {
      const category = this.normalizationService.normalizeCategory(
        $(element).text(),
      );
      if (category) {
        categories.add(category);
      }
    });

    const rawSeller =
      $('#sellerProfileTriggerId').first().text() ||
      $('#merchant-info').first().text() ||
      $('[data-feature-name="merchant-info"]').first().text() ||
      null;

    return {
      externalProductId: normalizeText(externalProductId).toUpperCase(),
      productUrl: canonicalUrl ? normalizeText(canonicalUrl) : null,
      titleRaw: normalizeText(titleRaw),
      title: this.normalizationService.normalizeTitle(titleRaw),
      slug: this.extractSlug(canonicalUrl, titleRaw),
      ratingAvg: this.extractFloat(
        $('[data-hook="rating-out-of-text"]').first().text() ||
          $('span.a-icon-alt').first().text(),
      ),
      reviewsCount: this.extractInt(
        $('#acrCustomerReviewText').first().text() ||
          $('[data-hook="total-review-count"]').first().text(),
      ),
      categories: [...categories],
      brand: this.normalizationService.normalizeBrand(
        $('#bylineInfo').first().text() ||
          $('[data-feature-name="bylineInfo"]').first().text() ||
          $('[data-csa-c-content-id="bylineInfo"]').first().text(),
      ),
      seller: this.normalizationService.normalizeSeller(rawSeller),
    };
  }

  /**
   * Extracts original saved URL embedded in browser-exported HTML.
   * Used as fallback when canonical URL is missing.
   * @param html {string} Product snapshot HTML
   * @returns {string | null} Extracted URL or null
   */
  private extractSavedFromUrl(html: string): string | null {
    const match = html.match(/saved from url=\([^)]*\)(https?:[^\s>]+)/i);
    return match?.[1] ? normalizeText(match[1]) : null;
  }

  /**
   * Extracts ASIN from canonical product URL.
   * Returns null when URL is absent or does not match expected Amazon pattern.
   * @param url {string | null} Product URL candidate
   * @returns {string | null} Extracted ASIN or null
   */
  private extractAsinFromUrl(url: string | null): string | null {
    if (!url) {
      return null;
    }

    const match = url.match(/\/dp\/([A-Z0-9]{10})/i);
    return match?.[1]?.toUpperCase() ?? null;
  }

  /**
   * Extracts ASIN directly from raw HTML using fallback regex.
   * Useful when structured selectors are unavailable.
   * @param html {string} Product snapshot HTML
   * @returns {string | null} Extracted ASIN or null
   */
  private extractAsinFromHtml(html: string): string | null {
    const match = html.match(
      /(?:"asin"|id="asin"|name="asin")[^A-Z0-9]*([A-Z0-9]{10})/i,
    );
    return match?.[1]?.toUpperCase() ?? null;
  }

  /**
   * Derives normalized product slug from canonical URL or title fallback.
   * Falls back to title-based slug when URL parsing fails.
   * @param url {string | null} Product URL candidate
   * @param titleRaw {string} Raw product title
   * @returns {string | null} Normalized slug or null
   */
  private extractSlug(url: string | null, titleRaw: string): string | null {
    if (url) {
      try {
        const parsedUrl = new URL(url);
        const slugMatch = parsedUrl.pathname.match(
          /\/([^/]+)\/dp\/[A-Z0-9]{10}/i,
        );
        if (slugMatch?.[1]) {
          return this.normalizationService.normalizeSlug(slugMatch[1]);
        }
      } catch {
        return this.normalizationService.normalizeSlug(titleRaw);
      }
    }

    return this.normalizationService.normalizeSlug(titleRaw);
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

  /**
   * Extracts integer value from raw count text.
   * Strips all non-digit characters before parsing.
   * @param rawValue {string} Raw numeric text
   * @returns {number | null} Parsed integer or null
   */
  private extractInt(rawValue: string): number | null {
    const normalized = normalizeText(rawValue).replace(/[^0-9]/g, '');
    return normalized ? Number.parseInt(normalized, 10) : null;
  }
}
