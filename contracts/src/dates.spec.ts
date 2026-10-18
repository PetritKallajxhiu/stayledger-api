import { describe, expect, it } from 'vitest';
import {
  addDays,
  diffDays,
  isIsoDate,
  nightsBetween,
  nightsInYear,
  overlapRange,
  todayIn,
} from './dates.js';

describe('dates', () => {
  it('validates real calendar dates only', () => {
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('2026-1-01')).toBe(false);
    expect(isIsoDate(20260101)).toBe(false);
  });

  it('adds days across month, year and DST boundaries', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30'); // EU DST switch
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('counts nights with an exclusive checkout', () => {
    expect(nightsBetween('2026-07-08', '2026-07-15')).toBe(7);
    expect(nightsBetween('2026-07-08', '2026-07-08')).toBe(0);
    expect(nightsBetween('2026-07-15', '2026-07-08')).toBe(0);
    expect(diffDays('2026-07-15', '2026-07-08')).toBe(-7);
  });

  it('computes half-open overlaps', () => {
    expect(
      overlapRange(
        { start: '2026-07-01', end: '2026-07-05' },
        { start: '2026-07-05', end: '2026-07-09' },
      ),
    ).toBeNull();
    expect(
      overlapRange(
        { start: '2026-07-01', end: '2026-07-06' },
        { start: '2026-07-05', end: '2026-07-09' },
      ),
    ).toEqual({
      start: '2026-07-05',
      end: '2026-07-06',
      nights: 1,
    });
  });

  it('splits stays across calendar years', () => {
    expect(nightsInYear('2026-12-29', '2027-01-03', 2026)).toBe(3);
    expect(nightsInYear('2026-12-29', '2027-01-03', 2027)).toBe(2);
    expect(nightsInYear('2025-06-01', '2025-06-05', 2026)).toBe(0);
  });

  it('resolves today in a time zone', () => {
    const instant = new Date('2026-10-18T23:30:00Z');
    expect(todayIn('Europe/London', instant)).toBe('2026-10-19');
    expect(todayIn('America/New_York', instant)).toBe('2026-10-18');
  });
});
