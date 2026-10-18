import { CALENDAR_MAX_DAYS, MAX_STAY_NIGHTS, addDays } from '@stayledger/contracts';
import { calendarRangeErrors, rangeFilterErrors, stayDateErrors } from './stay-dates.js';

describe('stayDateErrors', () => {
  it('accepts a one-night stay', () => {
    expect(stayDateErrors('2026-11-12', '2026-11-13')).toEqual([]);
  });

  it('rejects a checkout on or before check-in', () => {
    const sameDay = stayDateErrors('2026-11-12', '2026-11-12');
    expect(sameDay).toEqual([{ field: 'checkOut', message: 'Check-out must be after check-in.' }]);
    expect(stayDateErrors('2026-11-12', '2026-11-10')).toEqual(sameDay);
  });

  it(`accepts up to ${MAX_STAY_NIGHTS} nights and rejects longer stays`, () => {
    expect(stayDateErrors('2026-01-01', addDays('2026-01-01', MAX_STAY_NIGHTS))).toEqual([]);
    expect(stayDateErrors('2026-01-01', addDays('2026-01-01', MAX_STAY_NIGHTS + 1))).toEqual([
      { field: 'checkOut', message: `A stay can be at most ${MAX_STAY_NIGHTS} nights.` },
    ]);
  });

  it('counts nights across month, year and DST boundaries', () => {
    expect(stayDateErrors('2026-12-30', '2027-01-02')).toEqual([]);
    expect(stayDateErrors('2026-03-28', '2026-03-30')).toEqual([]);
  });
});

describe('rangeFilterErrors', () => {
  it('accepts open-ended or ordered ranges', () => {
    expect(rangeFilterErrors(undefined, undefined)).toEqual([]);
    expect(rangeFilterErrors('2026-11-01', undefined)).toEqual([]);
    expect(rangeFilterErrors(undefined, '2026-11-01')).toEqual([]);
    expect(rangeFilterErrors('2026-11-01', '2026-11-02')).toEqual([]);
  });

  it('rejects an empty or inverted range', () => {
    expect(rangeFilterErrors('2026-11-01', '2026-11-01')).toHaveLength(1);
    expect(rangeFilterErrors('2026-11-02', '2026-11-01')[0]?.field).toBe('to');
  });
});

describe('calendarRangeErrors', () => {
  it(`accepts 1 to ${CALENDAR_MAX_DAYS} days`, () => {
    expect(calendarRangeErrors('2026-11-01', '2026-11-02')).toEqual([]);
    expect(calendarRangeErrors('2026-11-01', addDays('2026-11-01', CALENDAR_MAX_DAYS))).toEqual([]);
  });

  it('rejects an empty, inverted or too long window', () => {
    expect(calendarRangeErrors('2026-11-01', '2026-11-01')[0]?.field).toBe('to');
    expect(calendarRangeErrors('2026-11-05', '2026-11-01')[0]?.field).toBe('to');
    expect(calendarRangeErrors('2026-11-01', addDays('2026-11-01', CALENDAR_MAX_DAYS + 1))).toEqual(
      [{ field: 'to', message: `The calendar shows at most ${CALENDAR_MAX_DAYS} days.` }],
    );
  });
});
