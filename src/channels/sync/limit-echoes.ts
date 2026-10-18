import type { ChannelKey, ExportDestination, IsoDate } from '@stayledger/contracts';
import { BOOKINGS_NEVER_MIRRORED } from '../../reservations/conflicts/conflict-detector.js';
import type { ClassifiedEvent } from '../ical/event-classifier.js';

/**
 * Echoes of our night-cap limit block.
 *
 * While enforcement is active, every export feed of the property publishes a
 * "Not available" block from today to the end of the year. Date-only
 * platforms that import our feed re-publish it under their own UID as an
 * unavailable range. No entry of ours covers it, so the mirror rule cannot
 * recognise it: it would count as nights (keeping enforcement on for good)
 * and overlap every stay as a conflict. It is recognised once, when the event
 * is first imported, and the entry is flagged for good (`limitEcho`).
 */

/** Half-open range [start, end) closed by enforcement. */
export interface LimitRange {
  start: IsoDate;
  end: IsoDate;
}

/** Whether a platform importing one of these feeds receives our limit block. */
export function receivesOurFeeds(
  channel: ChannelKey,
  destinations: readonly ExportDestination[],
): boolean {
  return destinations.some((destination) => destination === channel || destination === 'any');
}

/**
 * Whether a newly imported event is a platform's copy of the limit block now
 * in force. The caller only passes a range when the event's platform imports
 * one of our feeds. Airbnb publishes its own bookings as "Reserved" and
 * re-publishes imported dates as blocks, so its bookings are never echoes.
 *
 * The block always ends on 1 January of the next year, and a platform's copy
 * keeps that end. Its start is not reliable: the platform may still show the
 * copy from the day enforcement began, or merge it with adjacent unavailable
 * dates. So the copy is recognised by its end, not by lying inside today's
 * range: a short stay inside the closed period is far more likely a genuine
 * booking (or a copy of one of our stays, which the mirror rule handles).
 */
export function isLimitEcho(
  event: Pick<ClassifiedEvent, 'kind' | 'checkIn' | 'checkOut'>,
  channel: ChannelKey,
  limit: LimitRange | null,
): boolean {
  if (!limit) return false;
  if (event.kind === 'reservation' && BOOKINGS_NEVER_MIRRORED.has(channel)) return false;
  return event.checkOut === limit.end && event.checkIn < limit.end;
}
