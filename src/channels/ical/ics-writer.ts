import type { IsoDate } from '@stayledger/contracts';

/** RFC 5545 §3.1: content lines are folded so no line exceeds 75 octets (excluding CRLF). */
const MAX_LINE_OCTETS = 75;
const CRLF = '\r\n';

/** Escapes a TEXT value (RFC 5545 §3.3.11). */
export function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/**
 * Folds a content line at 75 octets. Continuation lines start with a space,
 * which counts towards their 75 octets. Multi-byte UTF-8 characters are never
 * split.
 */
export function foldLine(line: string): string {
  const segments: string[] = [];
  let current = '';
  let octets = 0;
  let limit = MAX_LINE_OCTETS;
  for (const char of line) {
    const size = Buffer.byteLength(char, 'utf8');
    if (octets + size > limit) {
      segments.push(current);
      current = '';
      octets = 0;
      limit = MAX_LINE_OCTETS - 1;
    }
    current += char;
    octets += size;
  }
  segments.push(current);
  return segments.join(`${CRLF} `);
}

/** `2026-10-18` → `20261018` (VALUE=DATE). */
export function formatDate(date: IsoDate): string {
  return date.replaceAll('-', '');
}

/** UTC DATE-TIME form, e.g. `20261018T093000Z`. */
export function formatUtc(instant: Date): string {
  return `${instant.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
}

export interface IcsEvent {
  uid: string;
  stamp: Date;
  start: IsoDate;
  /** Exclusive. */
  end: IsoDate;
  summary: string;
  description?: string;
}

export interface IcsCalendar {
  prodId: string;
  name?: string;
  events: IcsEvent[];
}

function eventLines(event: IcsEvent): string[] {
  return [
    'BEGIN:VEVENT',
    `UID:${escapeText(event.uid)}`,
    `DTSTAMP:${formatUtc(event.stamp)}`,
    `DTSTART;VALUE=DATE:${formatDate(event.start)}`,
    `DTEND;VALUE=DATE:${formatDate(event.end)}`,
    `SUMMARY:${escapeText(event.summary)}`,
    ...(event.description ? [`DESCRIPTION:${escapeText(event.description)}`] : []),
    'END:VEVENT',
  ];
}

/** Serialises all-day events as an RFC 5545 calendar with CRLF line endings and folded lines. */
export function writeCalendar(calendar: IcsCalendar): string {
  const lines = [
    'BEGIN:VCALENDAR',
    `PRODID:${calendar.prodId}`,
    'VERSION:2.0',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...(calendar.name ? [`X-WR-CALNAME:${escapeText(calendar.name)}`] : []),
    ...calendar.events.flatMap(eventLines),
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join(CRLF) + CRLF;
}
