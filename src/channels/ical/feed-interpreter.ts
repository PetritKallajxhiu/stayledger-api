import type { ChannelKey, IsoDate } from '@stayledger/contracts';
import { type ClassifiedEvent, classifyEvent } from './event-classifier.js';
import { parseCalendar } from './ics-parser.js';

export interface InterpretedFeed {
  /** VEVENT components in the feed. */
  total: number;
  /** Events to import, one per UID. */
  events: ClassifiedEvent[];
  /** Events skipped by the parser plus our own echoed events. */
  ignored: number;
  /** Not every event was read, so absences prove nothing. */
  truncated: boolean;
}

/** Parses a feed body and classifies its events for the platform it belongs to. */
export function interpretFeed(
  body: Buffer,
  channel: ChannelKey,
  timezone: string,
): InterpretedFeed {
  const parsed = parseCalendar(body, timezone);
  const events: ClassifiedEvent[] = [];
  for (const event of parsed.events) {
    const classified = classifyEvent(event, channel);
    if (classified) events.push(classified);
  }
  return {
    total: parsed.total,
    events,
    ignored: parsed.ignored + (parsed.events.length - events.length),
    truncated: parsed.truncated,
  };
}

/** Events that still occupy nights after `today` (checkout exclusive). */
export function countFutureEvents(events: ClassifiedEvent[], today: IsoDate): number {
  return events.filter((event) => event.status !== 'cancelled' && event.checkOut > today).length;
}

/** Earliest check-in and latest checkout of the active events, for a quick sanity check. */
export function dateRange(events: ClassifiedEvent[]): { from: IsoDate; to: IsoDate } | null {
  const active = events.filter((event) => event.status !== 'cancelled');
  const first = active[0];
  if (!first) return null;
  let from = first.checkIn;
  let to = first.checkOut;
  for (const event of active) {
    if (event.checkIn < from) from = event.checkIn;
    if (event.checkOut > to) to = event.checkOut;
  }
  return { from, to };
}
