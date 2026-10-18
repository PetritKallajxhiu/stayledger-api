import type { Types } from 'mongoose';
import type { ExportFeedRecord } from '../../channels/schemas/export-feed.schema.js';
import { isImported } from '../reservation-rules.js';
import type { ReservationRecord } from '../reservation.schema.js';
import { type DetectionEntry, type ExportedFeed, findMirrors } from './conflict-detector.js';

/**
 * Echoes of our export feeds, judged from stored documents. A platform that
 * imports one of our feeds re-publishes our stays as its own unavailable
 * dates; conflict detection must not report them, and night counts and guest
 * figures must not count them. Every module recognises them with the same
 * rule (see `findMirrors`), from the same export feeds: active ones and those
 * retired within their grace period (`echoingFeeds` in the export feed
 * schema), plus entries flagged on import as copies of our limit block.
 */

/** Projection of the reservation fields echo and conflict detection read. */
export const DETECTION_FIELDS = {
  propertyId: 1,
  kind: 1,
  status: 1,
  source: 1,
  channel: 1,
  connectionId: 1,
  checkIn: 1,
  checkOut: 1,
  limitEcho: 1,
} as const;

export type DetectionRecord = Pick<
  ReservationRecord,
  | '_id'
  | 'propertyId'
  | 'kind'
  | 'status'
  | 'source'
  | 'channel'
  | 'connectionId'
  | 'checkIn'
  | 'checkOut'
  | 'limitEcho'
>;

/** Projection of the export feed fields echo detection reads. */
export const EXPORTED_FEED_FIELDS = { propertyId: 1, destination: 1, includeBlocks: 1 } as const;

export type ExportedFeedRecord = Pick<
  ExportFeedRecord,
  'propertyId' | 'destination' | 'includeBlocks'
>;

export function toDetectionEntry(record: Omit<DetectionRecord, 'propertyId'>): DetectionEntry {
  return {
    id: record._id.toHexString(),
    kind: record.kind,
    status: record.status,
    channel: record.channel ?? null,
    connectionId: record.connectionId?.toHexString() ?? null,
    imported: isImported(record),
    // Entries stored before the flag existed were never recognised as limit echoes.
    limitEcho: record.limitEcho ?? false,
    checkIn: record.checkIn,
    checkOut: record.checkOut,
  };
}

export function toExportedFeed(feed: Omit<ExportedFeedRecord, 'propertyId'>): ExportedFeed {
  return { destination: feed.destination, includeBlocks: feed.includeBlocks };
}

function byProperty<T extends { propertyId: Types.ObjectId }>(
  rows: readonly T[],
): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const id = row.propertyId.toHexString();
    grouped.set(id, [...(grouped.get(id) ?? []), row]);
  }
  return grouped;
}

/**
 * Ids of the entries that echo an export feed of their property, for entries
 * and feeds of any number of properties. Only the given entries can vouch for
 * an echo: one whose mirrored stays were not loaded is not recognised, which
 * errs towards counting it. Limit echoes are echoes even once no feed is left.
 */
export function findEchoes(
  entries: readonly DetectionRecord[],
  feeds: readonly ExportedFeedRecord[],
): Set<string> {
  const feedsByProperty = byProperty(feeds);
  const echoes = new Set<string>();
  for (const [propertyId, records] of byProperty(entries)) {
    const exported = (feedsByProperty.get(propertyId) ?? []).map(toExportedFeed);
    for (const id of findMirrors(records.map(toDetectionEntry), exported)) echoes.add(id);
  }
  return echoes;
}
