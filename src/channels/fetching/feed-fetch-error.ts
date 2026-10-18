import type { LoggerService } from '@nestjs/common';
import type { SyncErrorCode } from '@stayledger/contracts';

/**
 * A calendar feed could not be fetched or read. Only `code` (and the HTTP
 * status) reaches members, through SYNC_ERROR_HELP; the message never carries
 * the feed URL or anything from the response body.
 */
export class FeedFetchError extends Error {
  constructor(
    readonly code: SyncErrorCode,
    readonly httpStatus: number | null = null,
    options?: { cause?: unknown },
  ) {
    super(`Calendar feed could not be read (${code})`, options);
    this.name = 'FeedFetchError';
  }
}

/** Maps a non-success HTTP status from a calendar host to an error category. */
export function errorCodeForStatus(status: number): SyncErrorCode {
  if (status === 401 || status === 403) return 'http_unauthorized';
  if (status === 404 || status === 410) return 'http_not_found';
  if (status === 429) return 'http_rate_limited';
  if (status >= 500) return 'http_server_error';
  return 'http_error';
}

/** Name and code of an error, never its message: transport messages may echo request details. */
function safeSummary(error: unknown): { name?: string; code?: unknown } {
  if (!(error instanceof Error)) return {};
  return { name: error.name, code: (error as { code?: unknown }).code };
}

/**
 * Turns anything thrown while reading a feed into a FeedFetchError. Expected
 * feed problems pass through silently (they are reported to members); our own
 * failures are logged. Transport errors are logged by name and code only, so
 * a feed URL can never reach the logs through an error message.
 */
export function toSyncFailure(
  error: unknown,
  logger: Pick<LoggerService, 'error'>,
  connectionId: string | null,
): FeedFetchError {
  if (error instanceof FeedFetchError) {
    if (error.code === 'internal') {
      logger.error(
        { connectionId, cause: safeSummary(error.cause) },
        'Calendar feed could not be read for an unexpected reason',
      );
    }
    return error;
  }
  logger.error({ err: error, connectionId }, 'Calendar sync failed unexpectedly');
  return new FeedFetchError('internal', null, { cause: error });
}
