import {
  type BookingChannel,
  type Conflict,
  type ConflictType,
  type ExportDestination,
  type IsoDate,
  overlapRange,
  type ReservationKind,
  type ReservationStatus,
} from '@stayledger/contracts';

/**
 * Conflict detection for one property, as a pure function of its entries and
 * export feeds.
 *
 * Rules:
 * - Only non-cancelled entries (confirmed and tentative) take part.
 * - Two entries conflict when their nights overlap (half-open ranges), unless
 *   both come from the same calendar connection (a feed cannot double-book
 *   itself) or both are blocks.
 * - Overlaps that are entirely in the past (overlap end on or before today in
 *   the property's time zone) are not conflicts: nothing can be done about
 *   them, and platforms re-publishing old dates would otherwise raise alarms.
 * - Two reservations → `double_booking` (critical); a reservation and a block →
 *   `reservation_overlaps_block` (warning).
 * - Echoes are excluded first: platforms that import one of our export feeds
 *   re-publish our events in their own feed. An imported entry from channel X
 *   is a mirror when an export feed exists for destination X (or `any`) and
 *   every one of its nights is covered by other active entries whose channel
 *   is not X and that the feed publishes (blocks only when it includes them).
 *   Entries stay imported after their connection is removed, so past echoes
 *   of a disconnected calendar remain echoes.
 * - Exception: Airbnb publishes its own bookings as "Reserved" and re-publishes
 *   imported dates only as blocks, so an Airbnb reservation is always a real
 *   guest and never a mirror. This keeps the classic iCal-lag double booking
 *   (an Airbnb booking arriving on dates already sold elsewhere) visible.
 * - Entries flagged as echoes of our night-cap limit block (`limitEcho`) are
 *   always mirrors: no entry of ours covers that block.
 */

export type ConflictSeverity = Conflict['severity'];

export interface DetectionEntry {
  id: string;
  kind: ReservationKind;
  status: ReservationStatus;
  /** Booking channel; for imported entries, the channel of their connection. */
  channel: BookingChannel | null;
  /** Calendar connection that imported the entry; `null` for manual entries and removed connections. */
  connectionId: string | null;
  /** Read from a platform calendar feed (even if that connection was removed since); only these can be echoes. */
  imported: boolean;
  /** Recognised on import as a platform's copy of our night-cap limit block: always an echo. */
  limitEcho: boolean;
  checkIn: IsoDate;
  /** Exclusive. */
  checkOut: IsoDate;
}

/** An export feed of the property, as far as echoes are concerned. */
export interface ExportedFeed {
  destination: ExportDestination;
  /** The feed publishes blocks too, not only reservations. */
  includeBlocks: boolean;
}

export interface DetectedConflict {
  /** Both entry ids, sorted and joined with `:`. Stable across detections. */
  key: string;
  type: ConflictType;
  severity: ConflictSeverity;
  /** Sorted like the key. */
  reservationIds: [string, string];
  /** Channels of `reservationIds`, in the same order. */
  channels: [BookingChannel | null, BookingChannel | null];
  overlapStart: IsoDate;
  overlapEnd: IsoDate;
  nights: number;
}

interface DateRange {
  start: IsoDate;
  end: IsoDate;
}

/** Platforms whose reservations are never echoes: they re-publish imported dates as blocks. */
export const BOOKINGS_NEVER_MIRRORED: ReadonlySet<BookingChannel> = new Set(['airbnb']);

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function rangeOf(entry: DetectionEntry): DateRange {
  return { start: entry.checkIn, end: entry.checkOut };
}

function isActive(entry: DetectionEntry): boolean {
  return entry.status !== 'cancelled';
}

/** True when every night of `range` lies inside at least one of `intervals`. */
export function isRangeCovered(range: DateRange, intervals: readonly DateRange[]): boolean {
  const relevant = intervals
    .filter((interval) => interval.start < range.end && interval.end > range.start)
    .sort((a, b) => compare(a.start, b.start));
  let coveredUntil = range.start;
  for (const interval of relevant) {
    if (interval.start > coveredUntil) return false;
    if (interval.end > coveredUntil) coveredUntil = interval.end;
    if (coveredUntil >= range.end) return true;
  }
  return coveredUntil >= range.end;
}

export interface MirrorOptions {
  /**
   * Which entries may vouch for an echo; any entry by default. Export feeds
   * only accept entries recorded before the candidate, so that a genuine
   * booking is never taken for the echo of its own echo.
   */
  canCover?: (cover: DetectionEntry, candidate: DetectionEntry) => boolean;
}

/** Ids of imported entries that are a platform echoing our export feed back to us. */
export function findMirrors(
  entries: readonly DetectionEntry[],
  exportFeeds: readonly ExportedFeed[],
  options: MirrorOptions = {},
): Set<string> {
  const canCover = options.canCover ?? (() => true);
  const active = entries.filter(isActive);
  const mirrors = new Set<string>();
  for (const entry of active) {
    if (entry.limitEcho) {
      mirrors.add(entry.id);
      continue;
    }
    const channel = entry.channel;
    if (!entry.imported || channel === null || channel === 'direct') continue;
    if (entry.kind === 'reservation' && BOOKINGS_NEVER_MIRRORED.has(channel)) continue;
    const feeds = exportFeeds.filter(
      (feed) => feed.destination === channel || feed.destination === 'any',
    );
    if (!feeds.length) continue;
    // With several feeds the platform may import any of them: blocks count if one publishes them.
    const blocksPublished = feeds.some((feed) => feed.includeBlocks);
    const published = active.filter(
      (other) =>
        other.id !== entry.id &&
        other.channel !== channel &&
        // A copy of our limit block is itself an echo: it never vouches for another entry,
        // or every genuine stay inside the closed range would be hidden.
        !other.limitEcho &&
        (blocksPublished || other.kind === 'reservation') &&
        canCover(other, entry),
    );
    if (isRangeCovered(rangeOf(entry), published.map(rangeOf))) mirrors.add(entry.id);
  }
  return mirrors;
}

function toConflict(
  a: DetectionEntry,
  b: DetectionEntry,
  overlap: DateRange & { nights: number },
): DetectedConflict {
  const [first, second] = compare(a.id, b.id) <= 0 ? [a, b] : [b, a];
  const doubleBooking = first.kind === 'reservation' && second.kind === 'reservation';
  return {
    key: `${first.id}:${second.id}`,
    type: doubleBooking ? 'double_booking' : 'reservation_overlaps_block',
    severity: doubleBooking ? 'critical' : 'warning',
    reservationIds: [first.id, second.id],
    channels: [first.channel, second.channel],
    overlapStart: overlap.start,
    overlapEnd: overlap.end,
    nights: overlap.nights,
  };
}

/**
 * Conflicts among one property's entries, ordered by overlap start, then key.
 * `today` is the property's local date: overlaps ending on or before it are
 * over and left out.
 */
export function detectConflicts(
  entries: readonly DetectionEntry[],
  exportFeeds: readonly ExportedFeed[],
  today: IsoDate,
): DetectedConflict[] {
  const mirrors = findMirrors(entries, exportFeeds);
  const candidates = entries
    .filter((entry) => isActive(entry) && !mirrors.has(entry.id))
    .sort((a, b) => compare(a.checkIn, b.checkIn) || compare(a.id, b.id));

  const conflicts: DetectedConflict[] = [];
  for (const [index, a] of candidates.entries()) {
    for (const b of candidates.slice(index + 1)) {
      // Sorted by check-in: once b starts after a ends, no later entry overlaps a.
      if (b.checkIn >= a.checkOut) break;
      if (a.kind === 'block' && b.kind === 'block') continue;
      if (a.connectionId !== null && a.connectionId === b.connectionId) continue;
      const overlap = overlapRange(rangeOf(a), rangeOf(b));
      if (overlap && overlap.end > today) conflicts.push(toConflict(a, b, overlap));
    }
  }
  return conflicts.sort((a, b) => compare(a.overlapStart, b.overlapStart) || compare(a.key, b.key));
}
