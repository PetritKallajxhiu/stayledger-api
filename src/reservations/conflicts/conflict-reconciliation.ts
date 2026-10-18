import type { ConflictStatus, ConflictType, IsoDate } from '@stayledger/contracts';
import type { DetectedConflict } from './conflict-detector.js';

/** What reconciliation needs to know about a stored conflict. */
export interface StoredConflict extends Pick<
  DetectedConflict,
  'key' | 'type' | 'channels' | 'overlapStart' | 'overlapEnd' | 'nights'
> {
  id: string;
  status: ConflictStatus;
}

export interface ReopenedConflict {
  id: string;
  /** Status before reopening. */
  status: 'resolved' | 'dismissed';
  detected: DetectedConflict;
}

export interface RefreshedConflict {
  id: string;
  status: 'open' | 'dismissed';
  /** Type before the refresh; a block that turned into a booking escalates the conflict. */
  previousType: ConflictType;
  detected: DetectedConflict;
}

export interface ConflictChanges {
  /** Detected for the first time: open them and alert. */
  opened: DetectedConflict[];
  /**
   * Resolved earlier and detected again, or dismissed as a warning and now a
   * double booking: reopen them and alert again.
   */
  reopened: ReopenedConflict[];
  /** Still detected but their details changed (e.g. the overlap grew). */
  refreshed: RefreshedConflict[];
  /** Open and no longer detected: resolve them and their alerts. */
  resolved: StoredConflict[];
  /**
   * Open, no longer detected, and over (the stored overlap ended on or before
   * today): resolve them and their alerts without reporting it as news.
   */
  lapsed: StoredConflict[];
  /** Dismissed and no longer detected: the dismissal ends with the overlap. */
  expired: StoredConflict[];
}

function sameDetails(stored: StoredConflict, detected: DetectedConflict): boolean {
  return (
    stored.type === detected.type &&
    stored.overlapStart === detected.overlapStart &&
    stored.overlapEnd === detected.overlapEnd &&
    stored.nights === detected.nights &&
    stored.channels[0] === detected.channels[0] &&
    stored.channels[1] === detected.channels[1]
  );
}

function escalates(stored: StoredConflict, detected: DetectedConflict): boolean {
  return stored.type !== 'double_booking' && detected.type === 'double_booking';
}

/**
 * Compares stored conflicts of a property with a fresh detection.
 *
 * - new → open;
 * - open → refreshed while detected, resolved once it is not (lapsed when its
 *   overlap is over by `today`, the property's local date, since detection
 *   leaves past overlaps out);
 * - dismissed → stays dismissed while detected, resolved once it is not;
 *   reopened when it escalates to a double booking (the dismissal covered a
 *   booking overlapping a block, not two guests on the same nights);
 * - resolved → reopened when detected again.
 */
export function reconcileConflicts(
  stored: readonly StoredConflict[],
  detected: readonly DetectedConflict[],
  today: IsoDate,
): ConflictChanges {
  const storedByKey = new Map(stored.map((conflict) => [conflict.key, conflict]));
  const detectedKeys = new Set(detected.map((conflict) => conflict.key));
  const changes: ConflictChanges = {
    opened: [],
    reopened: [],
    refreshed: [],
    resolved: [],
    lapsed: [],
    expired: [],
  };

  for (const conflict of detected) {
    const existing = storedByKey.get(conflict.key);
    if (!existing) changes.opened.push(conflict);
    else if (existing.status === 'resolved') {
      changes.reopened.push({ id: existing.id, status: 'resolved', detected: conflict });
    } else if (existing.status === 'dismissed' && escalates(existing, conflict)) {
      changes.reopened.push({ id: existing.id, status: 'dismissed', detected: conflict });
    } else if (!sameDetails(existing, conflict)) {
      changes.refreshed.push({
        id: existing.id,
        status: existing.status,
        previousType: existing.type,
        detected: conflict,
      });
    }
  }
  for (const conflict of stored) {
    if (detectedKeys.has(conflict.key)) continue;
    if (conflict.status === 'open') {
      (conflict.overlapEnd <= today ? changes.lapsed : changes.resolved).push(conflict);
    } else if (conflict.status === 'dismissed') {
      changes.expired.push(conflict);
    }
  }
  return changes;
}
