import {
  effectiveHealth,
  feedFailingSeverity,
  healthAfterSync,
  healthWhenResumed,
  isSuspiciousDrop,
  MAX_BACKOFF_MS,
  nextSyncAfterFailure,
  nextSyncAfterSuccess,
  syncIntervalMinutes,
} from './sync-policy.js';

const NOW = new Date('2026-10-18T12:00:00Z');
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe('sync policy', () => {
  it('uses the larger of the deployment default and the plan minimum', () => {
    expect(syncIntervalMinutes(15, 10)).toBe(15);
    expect(syncIntervalMinutes(5, 30)).toBe(30);
  });

  it('adds ±10% jitter to the interval after a success', () => {
    const delay = (random: number) =>
      nextSyncAfterSuccess(NOW, 15, () => random).getTime() - NOW.getTime();
    expect(delay(0)).toBe(13.5 * MINUTE);
    expect(delay(0.5)).toBe(15 * MINUTE);
    expect(delay(1)).toBe(16.5 * MINUTE);
  });

  it('backs off exponentially after failures, capped at six hours', () => {
    const delay = (failures: number) =>
      nextSyncAfterFailure(NOW, 15, failures).getTime() - NOW.getTime();
    expect(delay(1)).toBe(30 * MINUTE);
    expect(delay(3)).toBe(120 * MINUTE);
    expect(delay(10)).toBe(MAX_BACKOFF_MS);
  });

  it('opens a warning after two failures and escalates after six or 24 hours', () => {
    const recent = new Date(NOW.getTime() - HOUR);
    expect(feedFailingSeverity(1, recent, NOW)).toBeNull();
    expect(feedFailingSeverity(2, recent, NOW)).toBe('warning');
    expect(feedFailingSeverity(6, recent, NOW)).toBe('critical');
    expect(feedFailingSeverity(2, new Date(NOW.getTime() - 24 * HOUR), NOW)).toBe('critical');
  });

  it.each([
    [3, 0, true],
    [2, 0, false],
    [10, 1, true],
    [10, 2, false],
    [5, 0, true],
    [7, 2, false],
    [30, 5, true],
    [0, 0, false],
  ])('flags a drop from %i to %i future events as suspicious: %s', (before, after, expected) => {
    expect(isSuspiciousDrop(before, after)).toBe(expected);
  });

  it('derives stored health from the run outcome', () => {
    expect(healthAfterSync('success', false)).toBe('healthy');
    expect(healthAfterSync('not_modified', false)).toBe('healthy');
    expect(healthAfterSync('held_back', false)).toBe('suspicious');
    expect(healthAfterSync('failed', false)).toBe('failing');
    expect(healthAfterSync('failed', true)).toBe('paused');
  });

  it('restores a sensible health when polling resumes', () => {
    expect(healthWhenResumed({ lastSuccessAt: null, lastError: null })).toBe('pending');
    expect(healthWhenResumed({ lastSuccessAt: NOW, lastError: null })).toBe('healthy');
    expect(healthWhenResumed({ lastSuccessAt: NOW, lastError: { code: 'timeout' } })).toBe(
      'failing',
    );
  });

  it('reports healthy feeds without a recent success as stale', () => {
    const healthy = { health: 'healthy' as const, paused: false };
    expect(
      effectiveHealth({ ...healthy, lastSuccessAt: new Date(NOW.getTime() - HOUR) }, NOW),
    ).toBe('healthy');
    expect(
      effectiveHealth({ ...healthy, lastSuccessAt: new Date(NOW.getTime() - 4 * HOUR) }, NOW),
    ).toBe('stale');
    expect(effectiveHealth({ ...healthy, paused: true, lastSuccessAt: NOW }, NOW)).toBe('paused');
    expect(
      effectiveHealth({ health: 'failing', paused: false, lastSuccessAt: new Date(0) }, NOW),
    ).toBe('failing');
  });
});
