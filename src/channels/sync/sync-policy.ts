import {
  type ConnectionHealth,
  STALE_AFTER_MINUTES,
  type SyncRunStatus,
} from '@stayledger/contracts';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** How long a worker owns a connection while syncing it. */
export const SYNC_LEASE_MS = 2 * MINUTE_MS;
/** Retry delay after a sync crashed on our side (not a feed failure). */
export const CRASH_RETRY_MS = 15 * MINUTE_MS;
/** Upper bound for the retry delay of a failing feed. */
export const MAX_BACKOFF_MS = 6 * HOUR_MS;
/** A failing feed's alert becomes critical after this many failures in a row... */
export const CRITICAL_AFTER_FAILURES = 6;
/** ...or once it has gone this long without a successful fetch. */
export const CRITICAL_AFTER_MS = 24 * HOUR_MS;
/** Failures in a row before a feed_failing alert opens (one blip is not worth an alert). */
export const ALERT_AFTER_FAILURES = 2;

/** Polling interval: the deployment default, raised to the plan's minimum. */
export function syncIntervalMinutes(defaultMinutes: number, planMinimumMinutes: number): number {
  return Math.max(defaultMinutes, planMinimumMinutes);
}

/** Next poll after a successful fetch: the interval with ±10% jitter so feeds do not align. */
export function nextSyncAfterSuccess(
  now: Date,
  intervalMinutes: number,
  random: () => number = Math.random,
): Date {
  const jitter = 0.9 + 0.2 * random();
  return new Date(now.getTime() + Math.round(intervalMinutes * MINUTE_MS * jitter));
}

/** Exponential backoff after `consecutiveFailures` failed fetches, capped at six hours. */
export function nextSyncAfterFailure(
  now: Date,
  intervalMinutes: number,
  consecutiveFailures: number,
): Date {
  const delay = Math.min(intervalMinutes * MINUTE_MS * 2 ** consecutiveFailures, MAX_BACKOFF_MS);
  return new Date(now.getTime() + delay);
}

/**
 * Severity of the feed_failing alert, or `null` while no alert is warranted.
 * `lastGoodAt` is the last successful fetch, or the connection's creation for
 * feeds that never worked.
 */
export function feedFailingSeverity(
  consecutiveFailures: number,
  lastGoodAt: Date,
  now: Date,
): 'warning' | 'critical' | null {
  if (consecutiveFailures < ALERT_AFTER_FAILURES) return null;
  const outage = now.getTime() - lastGoodAt.getTime();
  return consecutiveFailures >= CRITICAL_AFTER_FAILURES || outage >= CRITICAL_AFTER_MS
    ? 'critical'
    : 'warning';
}

/**
 * Empty-feed guard: a feed that suddenly loses (almost) all of its upcoming
 * events is more likely broken than cancelled en masse.
 */
export function isSuspiciousDrop(
  previousFutureEvents: number,
  currentFutureEvents: number,
): boolean {
  if (previousFutureEvents >= 3 && currentFutureEvents === 0) return true;
  const lost = previousFutureEvents - currentFutureEvents;
  return lost >= 5 && lost / previousFutureEvents > 0.8;
}

/** Stored health after a sync attempt. Paused connections stay paused even when synced on demand. */
export function healthAfterSync(status: SyncRunStatus, paused: boolean): ConnectionHealth {
  if (paused) return 'paused';
  if (status === 'failed') return 'failing';
  return status === 'held_back' ? 'suspicious' : 'healthy';
}

/** Health when a member resumes polling, before the next sync confirms it. */
export function healthWhenResumed(connection: {
  lastSuccessAt: Date | null;
  lastError: unknown;
}): ConnectionHealth {
  if (connection.lastError) return 'failing';
  return connection.lastSuccessAt ? 'healthy' : 'pending';
}

/**
 * Health as shown to members: a "healthy" feed whose last success is older
 * than {@link STALE_AFTER_MINUTES} is reported as stale.
 */
export function effectiveHealth(
  connection: { health: ConnectionHealth; paused: boolean; lastSuccessAt: Date | null },
  now: Date,
): ConnectionHealth {
  if (connection.paused) return 'paused';
  if (
    connection.health === 'healthy' &&
    connection.lastSuccessAt &&
    now.getTime() - connection.lastSuccessAt.getTime() > STALE_AFTER_MINUTES * MINUTE_MS
  ) {
    return 'stale';
  }
  return connection.health;
}
