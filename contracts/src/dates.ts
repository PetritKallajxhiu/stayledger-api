import { ISO_DATE_PATTERN, type IsoDate } from './common.js';

/**
 * Date-only arithmetic on `YYYY-MM-DD` strings. All maths happens in UTC so
 * results never depend on the machine's time zone.
 */

const DAY_MS = 86_400_000;

export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== 'string' || !ISO_DATE_PATTERN.test(value)) return false;
  // Reject impossible dates such as 2026-02-30.
  return toUtcDate(value).toISOString().slice(0, 10) === value;
}

function toUtcDate(date: IsoDate): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtcDate(date: Date): IsoDate {
  return date.toISOString().slice(0, 10);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromUtcDate(new Date(toUtcDate(date).getTime() + days * DAY_MS));
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function diffDays(from: IsoDate, to: IsoDate): number {
  return Math.round((toUtcDate(to).getTime() - toUtcDate(from).getTime()) / DAY_MS);
}

/** Nights in a stay; checkout is exclusive. */
export function nightsBetween(checkIn: IsoDate, checkOut: IsoDate): number {
  return Math.max(0, diffDays(checkIn, checkOut));
}

export function maxDate(a: IsoDate, b: IsoDate): IsoDate {
  return a >= b ? a : b;
}

export function minDate(a: IsoDate, b: IsoDate): IsoDate {
  return a <= b ? a : b;
}

/** Overlap of two half-open ranges [start, end), or `null` when they do not overlap. */
export function overlapRange(
  a: { start: IsoDate; end: IsoDate },
  b: { start: IsoDate; end: IsoDate },
): { start: IsoDate; end: IsoDate; nights: number } | null {
  const start = maxDate(a.start, b.start);
  const end = minDate(a.end, b.end);
  if (start >= end) return null;
  return { start, end, nights: diffDays(start, end) };
}

/** Today's date in an IANA time zone. */
export function todayIn(timeZone: string, now: Date = new Date()): IsoDate {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function startOfYear(year: number): IsoDate {
  return `${String(year).padStart(4, '0')}-01-01`;
}

/** Nights of [checkIn, checkOut) that fall inside calendar year `year`. */
export function nightsInYear(checkIn: IsoDate, checkOut: IsoDate, year: number): number {
  const overlap = overlapRange(
    { start: checkIn, end: checkOut },
    { start: startOfYear(year), end: startOfYear(year + 1) },
  );
  return overlap?.nights ?? 0;
}
