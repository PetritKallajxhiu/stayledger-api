import {
  CALENDAR_MAX_DAYS,
  diffDays,
  type FieldError,
  type IsoDate,
  MAX_STAY_NIGHTS,
} from '@stayledger/contracts';

/** Checks a stay: checkout after check-in, at most {@link MAX_STAY_NIGHTS} nights. */
export function stayDateErrors(checkIn: IsoDate, checkOut: IsoDate): FieldError[] {
  const nights = diffDays(checkIn, checkOut);
  if (nights < 1) {
    return [{ field: 'checkOut', message: 'Check-out must be after check-in.' }];
  }
  if (nights > MAX_STAY_NIGHTS) {
    return [{ field: 'checkOut', message: `A stay can be at most ${MAX_STAY_NIGHTS} nights.` }];
  }
  return [];
}

/** Checks an optional `[from, to)` filter: when both are given, `to` must be later. */
export function rangeFilterErrors(
  from: IsoDate | undefined,
  to: IsoDate | undefined,
): FieldError[] {
  if (from === undefined || to === undefined || from < to) return [];
  return [{ field: 'to', message: 'The end date must be after the start date.' }];
}

/** Checks a calendar window: `to` (exclusive) after `from`, at most {@link CALENDAR_MAX_DAYS} days. */
export function calendarRangeErrors(from: IsoDate, to: IsoDate): FieldError[] {
  const days = diffDays(from, to);
  if (days < 1) return [{ field: 'to', message: 'The end date must be after the start date.' }];
  if (days > CALENDAR_MAX_DAYS) {
    return [{ field: 'to', message: `The calendar shows at most ${CALENDAR_MAX_DAYS} days.` }];
  }
  return [];
}
