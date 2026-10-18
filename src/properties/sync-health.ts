import type { ConnectionHealth } from '@stayledger/contracts';

/** Most severe first: a property shows the worst state among its calendar connections. */
const SEVERITY_ORDER: readonly ConnectionHealth[] = [
  'failing',
  'suspicious',
  'stale',
  'pending',
  'paused',
  'healthy',
];

/** Worst health of a property's connections, or `null` when it has none. */
export function worstHealth(healths: Iterable<ConnectionHealth>): ConnectionHealth | null {
  let worst: ConnectionHealth | null = null;
  for (const health of healths) {
    if (worst === null || SEVERITY_ORDER.indexOf(health) < SEVERITY_ORDER.indexOf(worst)) {
      worst = health;
    }
  }
  return worst;
}
