import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class AppLogger {
  private readonly logger = new Logger('AmazonParser');

  /**
   * Writes informational application log entry.
   * Used for normal ingestion lifecycle events.
   * @param message {string} Log message
   * @returns {void} No return value
   */
  log(message: string): void {
    this.logger.log(message);
  }

  /**
   * Writes warning log entry for non-fatal anomalies.
   * Used when parsed data differs from requested input.
   * @param message {string} Warning message
   * @returns {void} No return value
   */
  warn(message: string): void {
    this.logger.warn(message);
  }

  /**
   * Writes error log entry with optional stack trace.
   * Used for ingestion failures and diagnostics.
   * @param message {string} Error message
   * @param trace {string | undefined} Optional stack trace
   * @returns {void} No return value
   */
  error(message: string, trace?: string): void {
    this.logger.error(message, trace);
  }
}
