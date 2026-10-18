import { parseCalendar } from '../ical/ics-parser.js';
import {
  buildExportCalendar,
  echoesOfOurFeeds,
  type ExportEntry,
  exportWindow,
  selectExportEntries,
} from './export-calendar.js';
import { etagFor, etagMatches } from './etag.js';

function entry(id: string, overrides: Partial<ExportEntry> = {}): ExportEntry {
  return {
    id,
    kind: 'reservation',
    channel: 'airbnb',
    connectionId: 'conn-airbnb',
    imported: overrides.connectionId !== null,
    limitEcho: false,
    checkIn: '2026-11-01',
    checkOut: '2026-11-04',
    createdAt: new Date('2026-10-01T08:00:00Z'),
    updatedAt: new Date('2026-10-10T08:30:00Z'),
    ...overrides,
  };
}

const ENTRIES = [
  entry('a1'),
  entry('b1', {
    channel: 'booking_com',
    connectionId: 'conn-booking',
    checkIn: '2026-11-10',
    checkOut: '2026-11-12',
  }),
  entry('d1', {
    channel: 'direct',
    connectionId: null,
    checkIn: '2026-11-20',
    checkOut: '2026-11-22',
  }),
  entry('m1', {
    kind: 'block',
    channel: null,
    connectionId: null,
    checkIn: '2026-12-01',
    checkOut: '2026-12-03',
  }),
  // A manual entry recorded as an Airbnb booking.
  entry('a2', { connectionId: null, checkIn: '2026-12-10', checkOut: '2026-12-12' }),
  // Imported from an Airbnb connection whose entries carry another channel label.
  entry('x1', {
    channel: 'other',
    connectionId: 'conn-airbnb',
    checkIn: '2026-12-20',
    checkOut: '2026-12-22',
  }),
];

describe('selectExportEntries', () => {
  it('leaves out everything that came from the destination platform (echo prevention)', () => {
    const selected = selectExportEntries(ENTRIES, {
      destination: 'airbnb',
      includeBlocks: true,
      destinationConnectionIds: new Set(['conn-airbnb']),
      echoIds: new Set(),
    });
    expect(selected.map((e) => e.id)).toEqual(['b1', 'd1', 'm1']);
  });

  it('includes blocks only on request', () => {
    const selected = selectExportEntries(ENTRIES, {
      destination: 'booking_com',
      includeBlocks: false,
      destinationConnectionIds: new Set(['conn-booking']),
      echoIds: new Set(),
    });
    expect(selected.map((e) => e.id)).toEqual(['a1', 'd1', 'a2', 'x1']);
  });

  it('publishes everything to the "any" destination', () => {
    const selected = selectExportEntries(ENTRIES, {
      destination: 'any',
      includeBlocks: true,
      destinationConnectionIds: new Set(),
      echoIds: new Set(),
    });
    expect(selected).toHaveLength(ENTRIES.length);
  });

  it('never publishes echoes of our own feeds, to any destination', () => {
    for (const destination of ['vrbo', 'any'] as const) {
      const selected = selectExportEntries(ENTRIES, {
        destination,
        includeBlocks: true,
        destinationConnectionIds: new Set(),
        echoIds: new Set(['b1']),
      });
      expect(selected.map((e) => e.id)).not.toContain('b1');
    }
  });
});

describe('echoesOfOurFeeds', () => {
  const at = (iso: string) => new Date(iso);
  const BOTH = [
    { destination: 'airbnb' as const, includeBlocks: true },
    { destination: 'booking_com' as const, includeBlocks: true },
  ];
  const direct = entry('d', {
    channel: 'direct',
    connectionId: null,
    createdAt: at('2026-10-01T08:00:00Z'),
  });
  // Airbnb and Booking.com each copy the direct stay from our feeds.
  const airbnbCopy = entry('a', {
    kind: 'block',
    createdAt: at('2026-10-01T11:00:00Z'),
  });
  const bookingCopy = entry('b', {
    channel: 'booking_com',
    connectionId: 'conn-booking',
    createdAt: at('2026-10-01T12:00:00Z'),
  });

  it('recognises each platform’s copy of a stay we publish', () => {
    expect(echoesOfOurFeeds([direct, airbnbCopy, bookingCopy], BOTH)).toEqual(new Set(['a', 'b']));
  });

  it('lets copies lapse after a cancellation instead of keeping each other alive', () => {
    // The older copy is published until its platform drops it; the newer one never is.
    expect(echoesOfOurFeeds([airbnbCopy, bookingCopy], BOTH)).toEqual(new Set(['b']));
  });

  it('never withholds a genuine booking because its copy came back', () => {
    const guest = entry('g', {
      channel: 'booking_com',
      connectionId: 'conn-booking',
      createdAt: at('2026-10-02T08:00:00Z'),
    });
    const copy = entry('c', { kind: 'block', createdAt: at('2026-10-02T10:00:00Z') });
    expect(echoesOfOurFeeds([guest, copy], BOTH)).toEqual(new Set(['c']));
  });

  it('needs an export feed to the copying platform', () => {
    expect(echoesOfOurFeeds([direct, bookingCopy], [])).toEqual(new Set());
  });

  it('never re-publishes a platform’s copy of our limit block', () => {
    const limitCopy = entry('l', {
      channel: 'booking_com',
      connectionId: 'conn-booking',
      limitEcho: true,
      checkIn: '2026-10-18',
      checkOut: '2027-01-01',
      createdAt: at('2026-10-18T10:00:00Z'),
    });
    const echoes = echoesOfOurFeeds([direct, limitCopy], BOTH);
    expect(echoes).toEqual(new Set(['l']));
    const toAirbnb = selectExportEntries([direct, limitCopy], {
      destination: 'airbnb',
      includeBlocks: true,
      destinationConnectionIds: new Set(['conn-airbnb']),
      echoIds: echoes,
    });
    expect(toAirbnb.map((e) => e.id)).toEqual(['d']);
  });
});

describe('exportWindow', () => {
  it('covers 30 days back and two years ahead', () => {
    expect(exportWindow('2026-10-18')).toEqual({
      checkOutFrom: '2026-09-18',
      checkInTo: '2028-10-17',
    });
  });
});

describe('buildExportCalendar', () => {
  const body = buildExportCalendar({
    propertyName: 'Canal House Loft, Amsterdam',
    entries: [
      entry('r2', { checkIn: '2026-11-10', checkOut: '2026-11-12' }),
      entry('r1', { kind: 'block', updatedAt: new Date('2026-10-11T09:00:00Z') }),
    ],
    limit: { propertyId: 'p1', start: '2026-12-20', end: '2027-01-01' },
  });

  it('writes a valid RFC 5545 calendar with CRLF line endings', () => {
    const lines = body.split('\r\n');
    expect(lines.slice(0, 6)).toEqual([
      'BEGIN:VCALENDAR',
      'PRODID:-//Stayledger//Hub Calendar//EN',
      'VERSION:2.0',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:Canal House Loft\\, Amsterdam (Stayledger)',
    ]);
    expect(body.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(body.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });

  it('publishes dates only, sorted, with stable UIDs and stamps', () => {
    expect(body).toContain(
      [
        'BEGIN:VEVENT',
        'UID:r1@stayledger.app',
        'DTSTAMP:20261011T090000Z',
        'DTSTART;VALUE=DATE:20261101',
        'DTEND;VALUE=DATE:20261104',
        'SUMMARY:Not available',
        'END:VEVENT',
        'BEGIN:VEVENT',
        'UID:r2@stayledger.app',
        'DTSTAMP:20261010T083000Z',
        'DTSTART;VALUE=DATE:20261110',
        'DTEND;VALUE=DATE:20261112',
        'SUMMARY:Reserved',
        'END:VEVENT',
      ].join('\r\n'),
    );
    expect(body).not.toMatch(/DESCRIPTION|ATTENDEE|ORGANIZER/);
  });

  it('adds the night-cap enforcement block', () => {
    expect(body).toContain('UID:limit-p1-2026@stayledger.app\r\n');
    const parsed = parseCalendar(Buffer.from(body), 'UTC');
    expect(parsed.events.at(-1)).toMatchObject({
      checkIn: '2026-12-20',
      checkOut: '2027-01-01',
      summary: 'Not available',
    });
  });

  it('is deterministic, so its hash can serve as an ETag', () => {
    const again = buildExportCalendar({
      propertyName: 'Canal House Loft, Amsterdam',
      entries: [
        entry('r1', { kind: 'block', updatedAt: new Date('2026-10-11T09:00:00Z') }),
        entry('r2', { checkIn: '2026-11-10', checkOut: '2026-11-12' }),
      ],
      limit: { propertyId: 'p1', start: '2026-12-20', end: '2027-01-01' },
    });
    expect(etagFor(again)).toBe(etagFor(body));
  });
});

describe('etagMatches', () => {
  it('compares If-None-Match lists weakly and honours *', () => {
    expect(etagMatches('"abc"', '"abc"')).toBe(true);
    expect(etagMatches('W/"abc"', '"abc"')).toBe(true);
    expect(etagMatches('"x", "abc"', '"abc"')).toBe(true);
    expect(etagMatches('*', '"abc"')).toBe(true);
    expect(etagMatches('"abd"', '"abc"')).toBe(false);
    expect(etagMatches(undefined, '"abc"')).toBe(false);
  });
});
