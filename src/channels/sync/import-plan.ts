import type {
  BlockReason,
  CancellationReason,
  IsoDate,
  ReservationKind,
  ReservationStatus,
} from '@stayledger/contracts';
import type { ClassifiedEvent } from '../ical/event-classifier.js';

/** What the importer needs to know about an entry it imported earlier from the same connection. */
export interface ImportedEntry {
  id: string;
  externalUid: string;
  kind: ReservationKind;
  status: ReservationStatus;
  checkIn: IsoDate;
  checkOut: IsoDate;
  blockReason: BlockReason | null;
  missingCount: number;
  cancellationReason: CancellationReason | null;
  /** A member reclassified the entry: its kind and block reason are no longer the feed's. */
  classifiedByMember: boolean;
}

export interface ImportContext {
  /** Today in the property's time zone. */
  today: IsoDate;
  /** Horizon recorded after the previous successful fetch. */
  previousHorizonEnd: IsoDate | null;
  /** False when the fetch cannot prove absences (anomalous or truncated feed). */
  applyRemovals: boolean;
}

export type EntryChange =
  /** New UID. */
  | { type: 'add'; event: ClassifiedEvent }
  /** Dates, kind or status changed, or a cancelled entry is back in the feed. */
  | { type: 'update'; id: string; event: ClassifiedEvent; reactivated: boolean }
  /** The feed marks the event STATUS:CANCELLED. */
  | { type: 'cancel'; id: string; event: ClassifiedEvent }
  /** Present and unchanged. */
  | { type: 'seen'; id: string; event: ClassifiedEvent }
  /** Absent, but not (yet) proof of a cancellation. */
  | { type: 'missing'; id: string }
  /** Absent often enough, upcoming and inside the horizon: cancelled as removed from the feed. */
  | { type: 'remove'; id: string };

export interface ImportStats {
  added: number;
  updated: number;
  cancelled: number;
  unchanged: number;
  /** New events that arrive already cancelled. */
  ignored: number;
}

export interface ImportPlan {
  changes: EntryChange[];
  stats: ImportStats;
  /** Missing entries a further absence would cancel: the next fetch must re-read the feed. */
  awaitingConfirmation: number;
  /** Latest checkout the feed vouches for, including entries awaiting confirmation of removal. */
  horizonEnd: IsoDate | null;
}

/** Absences needed, on consecutive successful fetches, before an entry is cancelled. */
export const ABSENCES_BEFORE_CANCELLATION = 2;

function differs(entry: ImportedEntry, event: ClassifiedEvent): boolean {
  return (
    entry.checkIn !== event.checkIn ||
    entry.checkOut !== event.checkOut ||
    entry.kind !== event.kind ||
    entry.status !== event.status ||
    entry.blockReason !== event.blockReason
  );
}

/**
 * The event as it applies to an entry: a member's classification of an entry
 * from a date-only platform outlives every sync, while dates and status keep
 * following the feed.
 */
function asClassified(entry: ImportedEntry, event: ClassifiedEvent): ClassifiedEvent {
  return entry.classifiedByMember
    ? { ...event, kind: entry.kind, blockReason: entry.blockReason }
    : event;
}

function planPresent(
  entry: ImportedEntry | undefined,
  incoming: ClassifiedEvent,
): EntryChange | null {
  if (!entry) return incoming.status === 'cancelled' ? null : { type: 'add', event: incoming };
  const event = asClassified(entry, incoming);
  if (entry.status === 'cancelled') {
    // Cancellations made by a member stand; feed-driven ones are undone when the event returns.
    if (event.status === 'cancelled' || entry.cancellationReason === 'manual')
      return { type: 'seen', id: entry.id, event };
    return { type: 'update', id: entry.id, event, reactivated: true };
  }
  if (event.status === 'cancelled') return { type: 'cancel', id: entry.id, event };
  return differs(entry, event)
    ? { type: 'update', id: entry.id, event, reactivated: false }
    : { type: 'seen', id: entry.id, event };
}

function latest(dates: IsoDate[]): IsoDate | null {
  return dates.reduce<IsoDate | null>(
    (max, date) => (max === null || date > max ? date : max),
    null,
  );
}

/**
 * Decides how one successful fetch changes the entries imported from a feed.
 *
 * A missing event is not proof of a cancellation: an entry is cancelled only
 * after {@link ABSENCES_BEFORE_CANCELLATION} consecutive absences, when it is
 * still upcoming (checkout after today) and it started within the horizon the
 * previous fetch covered. Past entries are kept untouched because platforms
 * such as Airbnb drop past dates from their feeds. Entries a member
 * reclassified keep their kind, also when they are re-dated or reappear.
 */
export function planImport(
  existing: ImportedEntry[],
  incoming: ClassifiedEvent[],
  context: ImportContext,
): ImportPlan {
  const byUid = new Map(existing.map((entry) => [entry.externalUid, entry]));
  const present = new Set<string>();
  const changes: EntryChange[] = [];
  const stats: ImportStats = { added: 0, updated: 0, cancelled: 0, unchanged: 0, ignored: 0 };

  for (const event of incoming) {
    present.add(event.uid);
    const change = planPresent(byUid.get(event.uid), event);
    if (!change) stats.ignored += 1;
    else changes.push(change);
    if (change?.type === 'add') stats.added += 1;
    else if (change?.type === 'update') stats.updated += 1;
    else if (change?.type === 'cancel') stats.cancelled += 1;
    else if (change?.type === 'seen') stats.unchanged += 1;
  }

  const missing: ImportedEntry[] = [];
  const holdHorizon: IsoDate[] = [];
  if (context.applyRemovals) {
    for (const entry of existing) {
      if (present.has(entry.externalUid) || entry.status === 'cancelled') continue;
      if (entry.checkOut <= context.today) continue;
      const withinHorizon =
        context.previousHorizonEnd !== null && entry.checkIn <= context.previousHorizonEnd;
      if (entry.missingCount + 1 >= ABSENCES_BEFORE_CANCELLATION && withinHorizon) {
        changes.push({ type: 'remove', id: entry.id });
        stats.cancelled += 1;
        continue;
      }
      changes.push({ type: 'missing', id: entry.id });
      missing.push(entry);
      // Keep the horizon over entries awaiting confirmation, so cancelling the
      // furthest booking does not shrink the horizon below it.
      if (withinHorizon) holdHorizon.push(entry.checkOut);
    }
  }

  const horizonEnd =
    latest([...incoming.map((event) => event.checkOut), ...holdHorizon]) ??
    context.previousHorizonEnd;
  const awaitingConfirmation = missing.filter(
    (entry) => horizonEnd !== null && entry.checkIn <= horizonEnd,
  ).length;
  return { changes, stats, awaitingConfirmation, horizonEnd };
}
