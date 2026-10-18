import {
  addDays,
  type BookingChannel,
  type ExportDestination,
  type IsoDate,
  type ReservationKind,
} from '@stayledger/contracts';
import {
  type DetectionEntry,
  type ExportedFeed,
  findMirrors,
} from '../../reservations/conflicts/conflict-detector.js';
import { OWN_UID_SUFFIX } from '../ical/event-classifier.js';
import { type IcsEvent, writeCalendar } from '../ical/ics-writer.js';

export const EXPORT_PRODID = '-//Stayledger//Hub Calendar//EN';
/** Recent stays stay visible for a month, so platforms do not reopen nights mid-stay. */
export const EXPORT_PAST_DAYS = 30;
/** Airbnb imports up to two years ahead. */
export const EXPORT_FUTURE_DAYS = 730;

/** A non-cancelled entry of the property, as far as an export needs to know. */
export interface ExportEntry {
  id: string;
  kind: ReservationKind;
  channel: BookingChannel | null;
  connectionId: string | null;
  /** Read from a platform calendar feed (even if that connection was removed since). */
  imported: boolean;
  /** A platform's copy of our night-cap limit block (see `DetectionEntry.limitEcho`). */
  limitEcho: boolean;
  checkIn: IsoDate;
  checkOut: IsoDate;
  /** When the entry was first recorded; an echo is always recorded after what it mirrors. */
  createdAt: Date;
  updatedAt: Date;
}

export interface ExportSelection {
  destination: ExportDestination;
  includeBlocks: boolean;
  /** Connections importing from the destination platform. */
  destinationConnectionIds: ReadonlySet<string>;
  /** Imported entries that echo our own feeds back (see {@link echoesOfOurFeeds}). */
  echoIds: ReadonlySet<string>;
}

/** Stays to publish: those with checkout after `today - 30` days and check-in before `today + 730`. */
export function exportWindow(today: IsoDate): { checkOutFrom: IsoDate; checkInTo: IsoDate } {
  return {
    checkOutFrom: addDays(today, -EXPORT_PAST_DAYS),
    checkInTo: addDays(today, EXPORT_FUTURE_DAYS),
  };
}

function recordedBefore(a: ExportEntry, b: ExportEntry): boolean {
  const difference = a.createdAt.getTime() - b.createdAt.getTime();
  return difference < 0 || (difference === 0 && a.id < b.id);
}

/**
 * Imported entries that only echo what we publish to their own platform.
 * They are never re-published: two platforms importing our feeds would
 * otherwise keep each other's copies of a stay alive, and its dates would
 * stay closed after a cancellation. The echo rule is conflict detection's,
 * except that only entries recorded before a candidate can vouch for it, so a
 * platform's genuine booking is never withheld because another platform's
 * copy of it came back later.
 */
export function echoesOfOurFeeds(
  entries: readonly ExportEntry[],
  exportFeeds: readonly ExportedFeed[],
): Set<string> {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const detection = entries.map((entry): DetectionEntry => ({
    id: entry.id,
    kind: entry.kind,
    status: 'confirmed',
    channel: entry.channel,
    connectionId: entry.connectionId,
    imported: entry.imported,
    limitEcho: entry.limitEcho,
    checkIn: entry.checkIn,
    checkOut: entry.checkOut,
  }));
  return findMirrors(detection, exportFeeds, {
    canCover: (cover, candidate) => {
      const earlier = byId.get(cover.id);
      const later = byId.get(candidate.id);
      return earlier !== undefined && later !== undefined && recordedBefore(earlier, later);
    },
  });
}

/**
 * Entries a destination should receive. Echo prevention: nothing that came
 * from the destination platform itself goes back to it, and no platform's
 * echo of our own feeds goes anywhere.
 */
export function selectExportEntries(
  entries: ExportEntry[],
  selection: ExportSelection,
): ExportEntry[] {
  return entries.filter((entry) => {
    if (entry.kind === 'block' && !selection.includeBlocks) return false;
    if (selection.echoIds.has(entry.id)) return false;
    if (selection.destination === 'any') return true;
    if (entry.channel === selection.destination) return false;
    return !(entry.connectionId && selection.destinationConnectionIds.has(entry.connectionId));
  });
}

export interface LimitBlock {
  propertyId: string;
  /** Half-open range [start, end). */
  start: IsoDate;
  end: IsoDate;
}

export interface ExportCalendarInput {
  propertyName: string;
  entries: ExportEntry[];
  /** Night-cap enforcement: dates to close on every platform. */
  limit: LimitBlock | null;
}

/**
 * The hub calendar for one destination: availability only, no guest data.
 * Output is deterministic for the same data (DTSTAMP comes from the entry's
 * last change), so the body hash works as an ETag.
 */
export function buildExportCalendar(input: ExportCalendarInput): string {
  const events: IcsEvent[] = [...input.entries]
    .sort((a, b) => a.checkIn.localeCompare(b.checkIn) || a.id.localeCompare(b.id))
    .map((entry) => ({
      uid: `${entry.id}${OWN_UID_SUFFIX}`,
      stamp: entry.updatedAt,
      start: entry.checkIn,
      end: entry.checkOut,
      summary: entry.kind === 'reservation' ? 'Reserved' : 'Not available',
    }));
  if (input.limit) {
    const { propertyId, start, end } = input.limit;
    events.push({
      uid: `limit-${propertyId}-${start.slice(0, 4)}${OWN_UID_SUFFIX}`,
      stamp: new Date(`${start}T00:00:00Z`),
      start,
      end,
      summary: 'Not available',
    });
  }
  return writeCalendar({
    prodId: EXPORT_PRODID,
    name: `${input.propertyName} (Stayledger)`,
    events,
  });
}
