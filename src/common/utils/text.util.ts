import { load } from 'cheerio';

/**
 * Decodes HTML entities from a raw text fragment.
 * Returns empty string when input is nullish.
 * @param value {string | null | undefined} Raw text that may contain encoded entities
 * @returns {string} Decoded plain-text value
 */
export function decodeHtmlEntities(value: string | null | undefined): string {
  if (!value) {
    return '';
  }

  const $ = load(`<div>${value}</div>`);
  return $.text();
}

/**
 * Normalizes arbitrary text by decoding entities and collapsing whitespace.
 * Used across parsers and normalization routines.
 * @param value {string | null | undefined} Raw source text
 * @returns {string} Trimmed normalized text
 */
export function normalizeText(value: string | null | undefined): string {
  return decodeHtmlEntities(value).replace(/\s+/g, ' ').trim();
}

/**
 * Converts text into URL-friendly slug format.
 * Removes accents, strips unsupported characters, and lowercases output.
 * @param value {string | null | undefined} Raw text to convert
 * @returns {string} Slugified value
 */
export function slugify(value: string | null | undefined): string {
  const normalized = normalizeText(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();

  return normalized;
}
