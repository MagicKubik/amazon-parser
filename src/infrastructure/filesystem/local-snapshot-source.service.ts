import { existsSync } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';

import { Injectable, NotFoundException } from '@nestjs/common';

import { HashingService } from '../hashing/hashing.service';
import type {
  LoadedSnapshot,
  SnapshotImportSource,
} from '@/common/types/snapshot.types';

interface LoadByPathsInput {
  productSnapshotPath: string;
  reviewSnapshotPaths?: string[];
  externalProductId?: string;
}

@Injectable()
export class LocalSnapshotSourceService {
  private readonly snapshotsRoot = join(process.cwd(), 'snapshots');

  constructor(private readonly hashingService: HashingService) {}

  /**
   * Loads snapshot files required for importing a product and its reviews.
   * Finds the product snapshot and associated review snapshots by ASIN.
   * If review snapshots are missing, falls back to using the product snapshot.
   * @param externalProductId {string} Amazon product ASIN
   * @returns {Promise<SnapshotImportSource>} Resolved snapshot source for ingestion
   */
  async loadImportSourceByAsin(
    externalProductId: string,
  ): Promise<SnapshotImportSource> {
    const normalizedAsin = externalProductId.toUpperCase();
    const productSnapshot =
      await this.findProductSnapshotByAsin(normalizedAsin);

    if (!productSnapshot) {
      throw new NotFoundException(
        `Product snapshot was not found for ASIN ${normalizedAsin}`,
      );
    }

    const reviewSnapshots =
      await this.findReviewSnapshotsByAsin(normalizedAsin);

    return {
      externalProductId: normalizedAsin,
      productSnapshot,
      reviewSnapshots:
        reviewSnapshots.length > 0 ? reviewSnapshots : [productSnapshot],
    };
  }

  /**
   * Loads snapshot files from explicitly provided filesystem paths.
   * Accepts optional review snapshot list and optional ASIN override.
   * @param input {LoadByPathsInput} Snapshot path payload for ingestion
   * @returns {Promise<SnapshotImportSource>} Resolved snapshot source for import execution
   */
  async loadImportSourceByPaths(
    input: LoadByPathsInput,
  ): Promise<SnapshotImportSource> {
    const productSnapshot = await this.loadSnapshotByPath(
      input.productSnapshotPath,
    );
    const reviewSnapshots =
      input.reviewSnapshotPaths && input.reviewSnapshotPaths.length > 0
        ? await Promise.all(
            input.reviewSnapshotPaths.map((snapshotPath) =>
              this.loadSnapshotByPath(snapshotPath),
            ),
          )
        : [productSnapshot];

    return {
      externalProductId: input.externalProductId?.toUpperCase() ?? null,
      productSnapshot,
      reviewSnapshots,
    };
  }

  /**
   * Finds the most relevant product snapshot file for a given ASIN.
   * Prioritizes product snapshot patterns before falling back to any matching HTML.
   * @param externalProductId {string} Amazon product ASIN
   * @returns {Promise<LoadedSnapshot | null>} Matching product snapshot or null
   */
  private async findProductSnapshotByAsin(
    externalProductId: string,
  ): Promise<LoadedSnapshot | null> {
    const filePaths = await this.listHtmlFiles();
    const rankedCandidates = this.rankFilePaths(filePaths);

    for (const filePath of rankedCandidates) {
      const snapshot = await this.loadSnapshotFromResolvedPath(filePath);
      if (
        this.snapshotContainsAsin(snapshot.html, externalProductId) &&
        this.isProductSnapshot(snapshot.html)
      ) {
        return snapshot;
      }
    }

    for (const filePath of rankedCandidates) {
      const snapshot = await this.loadSnapshotFromResolvedPath(filePath);
      if (this.snapshotContainsAsin(snapshot.html, externalProductId)) {
        return snapshot;
      }
    }

    return null;
  }

  /**
   * Collects review snapshots associated with a given ASIN.
   * Filters HTML files by ASIN markers and review-specific selectors.
   * @param externalProductId {string} Amazon product ASIN
   * @returns {Promise<LoadedSnapshot[]>} Matching review snapshots
   */
  private async findReviewSnapshotsByAsin(
    externalProductId: string,
  ): Promise<LoadedSnapshot[]> {
    const filePaths = this.rankFilePaths(await this.listHtmlFiles());
    const snapshots = await Promise.all(
      filePaths.map((filePath) => this.loadSnapshotFromResolvedPath(filePath)),
    );

    return snapshots.filter(
      (snapshot) =>
        this.snapshotContainsAsin(snapshot.html, externalProductId) &&
        this.isReviewSnapshot(snapshot.html),
    );
  }

  /**
   * Loads a single snapshot file from a relative or absolute path.
   * Resolves path candidates and returns parsed descriptor plus HTML contents.
   * @param filePath {string} User-provided snapshot path
   * @returns {Promise<LoadedSnapshot>} Loaded snapshot object
   */
  private async loadSnapshotByPath(filePath: string): Promise<LoadedSnapshot> {
    const resolvedPath = this.resolveSnapshotPath(filePath);
    return this.loadSnapshotFromResolvedPath(resolvedPath);
  }

  /**
   * Reads snapshot contents and file metadata from a resolved path.
   * Builds checksum and capture timestamp used during ingestion.
   * @param resolvedPath {string} Absolute path to HTML snapshot
   * @returns {Promise<LoadedSnapshot>} Loaded snapshot with descriptor metadata
   */
  private async loadSnapshotFromResolvedPath(
    resolvedPath: string,
  ): Promise<LoadedSnapshot> {
    const [html, fileStat] = await Promise.all([
      readFile(resolvedPath, 'utf8'),
      stat(resolvedPath),
    ]);

    return {
      descriptor: {
        path: resolvedPath,
        checksum: this.hashingService.hashText(html),
        capturedAt: fileStat.mtime,
      },
      html,
    };
  }

  /**
   * Resolves a snapshot path against project root and snapshots directory.
   * Throws when file cannot be found in any supported location.
   * @param filePath {string} Relative or absolute snapshot path
   * @returns {string} Resolved absolute file path
   */
  private resolveSnapshotPath(filePath: string): string {
    const candidates = isAbsolute(filePath)
      ? [filePath]
      : [
          resolve(process.cwd(), filePath),
          resolve(this.snapshotsRoot, filePath),
        ];

    const resolved = candidates.find((candidate) => existsSync(candidate));
    if (!resolved) {
      throw new NotFoundException(`Snapshot file was not found: ${filePath}`);
    }

    return resolved;
  }

  /**
   * Discovers all HTML snapshot files from supported snapshot roots.
   * Deduplicates results gathered from flat and nested snapshot folders.
   * @returns {Promise<string[]>} Absolute paths to discovered HTML files
   */
  private async listHtmlFiles(): Promise<string[]> {
    const roots = [
      this.snapshotsRoot,
      join(this.snapshotsRoot, 'product'),
      join(this.snapshotsRoot, 'products'),
      join(this.snapshotsRoot, 'reviews'),
    ].filter(
      (root, index, values) =>
        values.indexOf(root) === index && existsSync(root),
    );

    const discovered = new Set<string>();
    for (const root of roots) {
      const files = await this.collectHtmlFiles(root);
      for (const file of files) {
        discovered.add(file);
      }
    }

    return [...discovered];
  }

  /**
   * Recursively collects HTML files under a given directory.
   * Skips auxiliary browser asset folders ending with `_files`.
   * @param root {string} Directory to scan
   * @returns {Promise<string[]>} Discovered HTML file paths
   */
  private async collectHtmlFiles(root: string): Promise<string[]> {
    const entries = await readdir(root, { withFileTypes: true });
    const files: string[] = [];

    for (const entry of entries) {
      if (entry.name.endsWith('_files')) {
        continue;
      }

      const fullPath = join(root, entry.name);
      if (entry.isDirectory()) {
        files.push(...(await this.collectHtmlFiles(fullPath)));
        continue;
      }

      if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) {
        files.push(fullPath);
      }
    }

    return files;
  }

  /**
   * Orders candidate snapshot files by folder relevance.
   * Higher scores prioritize product and review folders over generic locations.
   * @param filePaths {string[]} Snapshot file paths to rank
   * @returns {string[]} Ranked snapshot paths
   */
  private rankFilePaths(filePaths: string[]): string[] {
    return [...filePaths].sort((left, right) => {
      const leftScore = this.filePathScore(left);
      const rightScore = this.filePathScore(right);
      if (leftScore !== rightScore) {
        return rightScore - leftScore;
      }

      return left.localeCompare(right);
    });
  }

  /**
   * Assigns priority score to a snapshot path based on its folder.
   * Used to bias product and review file discovery toward expected directories.
   * @param filePath {string} Snapshot file path
   * @returns {number} Relative path priority score
   */
  private filePathScore(filePath: string): number {
    const normalized = filePath.toLowerCase();

    if (normalized.includes(`${this.snapshotsRoot.toLowerCase()}\\product`)) {
      return 30;
    }

    if (normalized.includes(`${this.snapshotsRoot.toLowerCase()}\\products`)) {
      return 25;
    }

    if (normalized.includes(`${this.snapshotsRoot.toLowerCase()}\\reviews`)) {
      return 20;
    }

    return 10;
  }

  /**
   * Checks whether snapshot HTML contains markers for a given ASIN.
   * Supports URL, attribute, input, and plain-text detection patterns.
   * @param html {string} Snapshot HTML contents
   * @param externalProductId {string} Amazon product ASIN
   * @returns {boolean} True when ASIN markers are detected
   */
  private snapshotContainsAsin(
    html: string,
    externalProductId: string,
  ): boolean {
    const normalizedAsin = externalProductId.toUpperCase();
    const patterns = [
      new RegExp(`/dp/${normalizedAsin}`, 'i'),
      new RegExp(`data-asin=["']${normalizedAsin}["']`, 'i'),
      new RegExp(`id=["']asin["'][^>]*value=["']${normalizedAsin}["']`, 'i'),
      new RegExp(`name=["']asin["'][^>]*value=["']${normalizedAsin}["']`, 'i'),
      new RegExp(`\\b${normalizedAsin}\\b`, 'i'),
    ];

    return patterns.some((pattern) => pattern.test(html));
  }

  /**
   * Determines whether HTML resembles a product page snapshot.
   * Relies on Amazon product title and review count selectors.
   * @param html {string} Snapshot HTML contents
   * @returns {boolean} True when product page markers are present
   */
  private isProductSnapshot(html: string): boolean {
    return /id=["']productTitle["']|id=["']titleSection["']|id=["']acrCustomerReviewText["']/i.test(
      html,
    );
  }

  /**
   * Determines whether HTML resembles a review listing snapshot.
   * Uses known Amazon review block selectors.
   * @param html {string} Snapshot HTML contents
   * @returns {boolean} True when review markers are present
   */
  private isReviewSnapshot(html: string): boolean {
    return /data-hook=["']review["']|customer_review-/i.test(html);
  }
}
