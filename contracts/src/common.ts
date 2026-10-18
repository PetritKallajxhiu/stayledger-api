/** MongoDB ObjectId serialised as a 24-character hex string. */
export type Id = string;

/** ISO-8601 instant in UTC, e.g. `2026-10-18T09:30:00.000Z`. */
export type IsoDateTime = string;

/**
 * Calendar date without time zone, `YYYY-MM-DD`.
 *
 * Stay dates are always property-local nights: `checkIn` is the first night,
 * `checkOut` is the departure day and is exclusive (RFC 5545 DTEND semantics).
 */
export type IsoDate = string;

export const ISO_DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export interface PageQuery {
  /** 1-based page number. */
  page?: number;
  pageSize?: number;
}

export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface FieldError {
  /** Dot-separated path of the offending field, e.g. `address.city`. */
  field: string;
  message: string;
}

/**
 * Error body returned by every failing API call (RFC 9457 problem details,
 * served as `application/problem+json`).
 */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  /** Stable machine-readable code, see {@link ERROR_CODES}. */
  code: ErrorCode;
  errors?: FieldError[];
  instance?: string;
  requestId?: string;
}

export const ERROR_CODES = [
  'validation_failed',
  'unauthenticated',
  'forbidden',
  'not_found',
  'conflict',
  'rate_limited',
  'csrf_invalid',
  'invalid_credentials',
  'email_not_verified',
  'account_locked',
  'token_invalid',
  'email_taken',
  'plan_limit_reached',
  'invitation_email_mismatch',
  'last_owner',
  'feed_fetch_failed',
  'internal_error',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ActorRef {
  type: 'user' | 'system';
  id?: Id;
  name?: string;
}
