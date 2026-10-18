import { readFileSync } from 'node:fs';
import { FeedFetchError } from '../fetching/feed-fetch-error.js';
import { MAX_FEED_EVENTS, parseCalendar, unfoldLines } from './ics-parser.js';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
const calendar = (...lines: string[]) =>
  Buffer.from(['BEGIN:VCALENDAR', 'VERSION:2.0', ...lines, 'END:VCALENDAR', ''].join('\r\n'));
const allDay = (uid: string, start: string, end: string) => [
  'BEGIN:VEVENT',
  `UID:${uid}`,
  `DTSTART;VALUE=DATE:${start}`,
  `DTEND;VALUE=DATE:${end}`,
  'SUMMARY:Reserved',
  'END:VEVENT',
];

describe('parseCalendar', () => {
  it('reads an Airbnb feed (CRLF, folded descriptions, all-day exclusive checkouts)', () => {
    const parsed = parseCalendar(fixture('airbnb.ics'), 'Europe/Amsterdam');

    expect(parsed).toMatchObject({ total: 5, ignored: 0, truncated: false });
    expect(parsed.events[0]).toEqual({
      uid: '1418fb94e984-a5b3a5c3e8bd1f1e5bd7ce2d1d1a57a1@airbnb.com',
      checkIn: '2026-11-01',
      checkOut: '2026-11-05',
      summary: 'Reserved',
      description:
        'Reservation URL: https://www.airbnb.com/hosting/reservations/details/HMQ8Z5W2RT\nPhone Number (Last 4 Digits): 4821',
      status: 'confirmed',
    });
    expect(parsed.events.map((event) => [event.checkIn, event.checkOut, event.summary])).toEqual([
      ['2026-11-01', '2026-11-05', 'Reserved'],
      ['2026-11-10', '2026-11-12', 'Airbnb (Not available)'],
      ['2026-11-18', '2026-11-21', 'Not available'],
      ['2026-12-22', '2026-12-28', 'Reserved'],
      ['2026-12-01', '2026-12-05', 'Not available'],
    ]);
  });

  it('reads a Booking.com feed with LF-only line endings', () => {
    const parsed = parseCalendar(fixture('booking-com.ics'), 'Europe/Amsterdam');
    expect(parsed.events.map((event) => [event.uid, event.checkIn, event.checkOut])).toEqual([
      ['2f8a6c1e3d5b7a9c@booking.com', '2026-11-03', '2026-11-06'],
      ['4b6d8f0a2c4e6a8c@booking.com', '2026-12-14', '2026-12-19'],
    ]);
    expect(parsed.events[0]?.summary).toBe('CLOSED - Not available');
  });

  it('reads a Vrbo feed including STATUS:CANCELLED', () => {
    const parsed = parseCalendar(fixture('vrbo.ics'), 'America/New_York');
    expect(parsed.events.map((event) => [event.summary, event.status])).toEqual([
      ['Reserved', 'confirmed'],
      ['Tentative', 'confirmed'],
      ['Blocked', 'confirmed'],
      ['Reserved', 'cancelled'],
    ]);
  });

  it('converts date-times to property-local nights and skips unusable events', () => {
    const parsed = parseCalendar(fixture('generic.ics'), 'Europe/London');

    expect(parsed.total).toBe(10);
    // Recurring, same-day, DTEND+DURATION and malformed events are ignored.
    expect(parsed.ignored).toBe(4);
    expect(
      Object.fromEntries(parsed.events.map((e) => [e.uid, [e.checkIn, e.checkOut, e.status]])),
    ).toEqual({
      // 00:30 in Amsterdam is still the previous evening in London.
      '0k7d3m2v9q1r5s8t@google.com': ['2026-11-01', '2026-11-05', 'confirmed'],
      // UTC instants are read in the property zone.
      '1a2b3c4d5e6f7g8h@google.com': ['2026-11-09', '2026-11-12', 'confirmed'],
      // Floating time + DURATION (2 days 20 hours) in the property zone.
      'floating-duration@example.org': ['2026-11-15', '2026-11-18', 'confirmed'],
      // A DATE start without an end is one night.
      'single-day@example.org': ['2026-11-20', '2026-11-21', 'confirmed'],
      'cancelled-weekend@example.org': ['2026-11-25', '2026-11-28', 'cancelled'],
      // Non-IANA TZID resolved through the feed's VTIMEZONE (UTC+1 in December).
      'outlook-zone@example.org': ['2026-12-04', '2026-12-07', 'confirmed'],
    });
    expect(parsed.events[0]?.summary).toBe('Direct booking, Jansen family');
  });

  it('applies the property time zone to UTC times near midnight', () => {
    const body = calendar(
      'BEGIN:VEVENT',
      'UID:late@example.org',
      'DTSTART:20261031T230000Z',
      'DTEND:20261103T100000Z',
      'END:VEVENT',
    );
    expect(parseCalendar(body, 'Europe/Amsterdam').events[0]).toMatchObject({
      checkIn: '2026-11-01',
      checkOut: '2026-11-03',
    });
    expect(parseCalendar(body, 'America/New_York').events[0]).toMatchObject({
      checkIn: '2026-10-31',
      checkOut: '2026-11-03',
    });
  });

  it('supports DATE durations and rejects zero or negative lengths', () => {
    const parsed = parseCalendar(
      calendar(
        'BEGIN:VEVENT',
        'UID:week@example.org',
        'DTSTART;VALUE=DATE:20261101',
        'DURATION:P1W',
        'END:VEVENT',
        ...allDay('backwards@example.org', '20261110', '20261108'),
        ...allDay('empty@example.org', '20261110', '20261110'),
      ),
      'UTC',
    );
    expect(parsed.events.map((event) => [event.uid, event.checkIn, event.checkOut])).toEqual([
      ['week@example.org', '2026-11-01', '2026-11-08'],
    ]);
    expect(parsed.ignored).toBe(2);
  });

  it('repairs folds that split a multi-byte UTF-8 character', () => {
    const folded = Buffer.concat([
      Buffer.from('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a@example.org\r\n'),
      Buffer.from('DTSTART;VALUE=DATE:20261101\r\nDTEND;VALUE=DATE:20261103\r\nSUMMARY:M'),
      Buffer.from([0xc3]),
      Buffer.from('\r\n '),
      Buffer.from([0xbc]),
      Buffer.from('ller\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n'),
    ]);
    expect(parseCalendar(folded, 'UTC').events[0]?.summary).toBe('Müller');
    expect(unfoldLines(Buffer.from('A\n\tB\r\n C')).toString()).toBe('ABC');
  });

  it('keeps the first of duplicate UIDs and derives a stable UID when missing', () => {
    const body = calendar(
      ...allDay('dup@example.org', '20261101', '20261103'),
      ...allDay('dup@example.org', '20261105', '20261107'),
      'BEGIN:VEVENT',
      'DTSTART;VALUE=DATE:20261110',
      'DTEND;VALUE=DATE:20261112',
      'SUMMARY:No uid',
      'END:VEVENT',
    );
    const first = parseCalendar(body, 'UTC');
    expect(first.events.map((event) => event.checkIn)).toEqual(['2026-11-01', '2026-11-10']);
    expect(first.ignored).toBe(1);
    expect(first.events[1]?.uid).toMatch(/^generated-[0-9a-f]{40}$/);
    expect(parseCalendar(body, 'UTC').events[1]?.uid).toBe(first.events[1]?.uid);
  });

  it('caps the number of events read', () => {
    const lines = Array.from({ length: MAX_FEED_EVENTS + 2 }, (_, index) =>
      allDay(`e${index}@example.org`, '20261101', '20261102'),
    ).flat();
    const parsed = parseCalendar(calendar(...lines), 'UTC');
    expect(parsed).toMatchObject({ total: MAX_FEED_EVENTS + 2, truncated: true, ignored: 2 });
    expect(parsed.events).toHaveLength(MAX_FEED_EVENTS);
  });

  describe('time zones defined in the feed', () => {
    const zone = (rule: string, start = '20150101T000000') => [
      'BEGIN:VTIMEZONE',
      'TZID:Custom/Zone',
      'BEGIN:STANDARD',
      `DTSTART:${start}`,
      `RRULE:${rule}`,
      'TZOFFSETFROM:+0500',
      'TZOFFSETTO:+0500',
      'END:STANDARD',
      'END:VTIMEZONE',
    ];
    const stay = (start: string, end: string) => [
      'BEGIN:VEVENT',
      'UID:custom-zone@example.org',
      `DTSTART;TZID=Custom/Zone:${start}`,
      `DTEND;TZID=Custom/Zone:${end}`,
      'END:VEVENT',
    ];
    /** Parses well within the time one sync may block the event loop. */
    function parseQuickly(body: Buffer, timezone = 'Europe/Amsterdam') {
      const started = performance.now();
      const parsed = parseCalendar(body, timezone);
      expect(performance.now() - started).toBeLessThan(1000);
      return parsed;
    }

    /** `count` feed-defined zones with `rule`, and one stay in each. */
    function manyZones(count: number, rule: string) {
      const zones = Array.from({ length: count }, (_, index) => [
        'BEGIN:VTIMEZONE',
        `TZID:Zone ${index}`,
        'BEGIN:STANDARD',
        'DTSTART:16010101T000000',
        `RRULE:${rule}`,
        'TZOFFSETFROM:+0500',
        'TZOFFSETTO:+0500',
        'END:STANDARD',
        'END:VTIMEZONE',
      ]).flat();
      const stays = Array.from({ length: count }, (_, index) => [
        'BEGIN:VEVENT',
        `UID:stay-${index}@example.org`,
        `DTSTART;TZID=Zone ${index}:20260601T010000`,
        `DTEND;TZID=Zone ${index}:20260605T110000`,
        'END:VEVENT',
      ]).flat();
      return calendar(...zones, ...stays);
    }

    it.each([
      'FREQ=YEARLY;BYMONTH=1;BYMONTHDAY=1',
      'FREQ=YEARLY;BYMONTH=1;BYDAY=1SU',
      'FREQ=YEARLY;BYMONTH=1;BYMONTHDAY=1,2,3,4,5,6,7;BYDAY=SU',
      'FREQ=YEARLY;BYMONTH=1;BYDAY=-1SU;UNTIL=20991231T000000Z',
      'FREQ=YEARLY',
    ])('uses the yearly rule %s', (rule) => {
      const parsed = parseQuickly(
        calendar(...zone(rule, '16010101T000000'), ...stay('20260601T010000', '20260605T110000')),
      );
      // 01:00 at UTC+5 is still the previous evening in Amsterdam.
      expect(parsed.events[0]).toMatchObject({ checkIn: '2026-05-31', checkOut: '2026-06-05' });
    });

    it('follows summer time in zones exported by Outlook', () => {
      const parsed = parseQuickly(
        calendar(
          'BEGIN:VTIMEZONE',
          'TZID:W. Europe Standard Time',
          'BEGIN:STANDARD',
          'DTSTART:16010101T030000',
          'TZOFFSETFROM:+0200',
          'TZOFFSETTO:+0100',
          'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=10',
          'END:STANDARD',
          'BEGIN:DAYLIGHT',
          'DTSTART:16010101T020000',
          'TZOFFSETFROM:+0100',
          'TZOFFSETTO:+0200',
          'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=3',
          'END:DAYLIGHT',
          'END:VTIMEZONE',
          'BEGIN:VEVENT',
          'UID:winter@example.org',
          'DTSTART;TZID=W. Europe Standard Time:20260115T003000',
          'DTEND;TZID=W. Europe Standard Time:20260120T003000',
          'END:VEVENT',
          'BEGIN:VEVENT',
          'UID:summer@example.org',
          'DTSTART;TZID=W. Europe Standard Time:20260701T013000',
          'DTEND;TZID=W. Europe Standard Time:20260705T013000',
          'END:VEVENT',
        ),
        'UTC',
      );
      // Read in UTC: 00:30 in winter (UTC+1) and 01:30 in summer (UTC+2) are the evening before.
      expect(parsed.events.map((event) => [event.uid, event.checkIn])).toEqual([
        ['winter@example.org', '2026-01-14'],
        ['summer@example.org', '2026-06-30'],
      ]);
    });

    it.each([
      ['a rule repeating every minute', 'FREQ=MINUTELY', '20260101T000000'],
      [
        'a yearly rule expanded to every few hours',
        'FREQ=YEARLY;BYHOUR=0,6,12,18',
        '20260101T000000',
      ],
      ['a rule that never matches', 'FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30', '20260101T000000'],
      [
        'a yearly rule that never matches',
        'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30;BYDAY=SU',
        '16010101T000000',
      ],
      ['a yearly rule by week number', 'FREQ=YEARLY;BYWEEKNO=1', '16010101T000000'],
      [
        'a yearly rule by day of the year',
        `FREQ=YEARLY;BYYEARDAY=${Array.from({ length: 366 }, (_, day) => day + 1).join(',')}`,
        '00010101T000000',
      ],
      [
        'a yearly rule listing many days',
        `FREQ=YEARLY;BYMONTH=1;BYMONTHDAY=${Array.from({ length: 31 }, (_, day) => day + 1).join(',')}`,
        '20260101T000000',
      ],
      ['a yearly rule changing more than once a year', 'FREQ=YEARLY;BYDAY=SU', '00010101T000000'],
    ])('ignores %s and reads the time in the property zone', (_name, rule, start) => {
      const parsed = parseQuickly(
        calendar(...zone(rule, start), ...stay('20260601T010000', '20260605T110000')),
      );
      expect(parsed.events[0]).toMatchObject({ checkIn: '2026-06-01', checkOut: '2026-06-05' });
    });

    it('does not expand zones for far-future times', () => {
      const parsed = parseQuickly(
        calendar(
          ...zone('FREQ=YEARLY;BYMONTH=1;BYMONTHDAY=1'),
          ...stay('99991201T010000', '99991205T110000'),
        ),
      );
      expect(parsed.events[0]).toMatchObject({ checkIn: '9999-12-01', checkOut: '9999-12-05' });
    });

    it('shares one transition budget between all zones of a feed', () => {
      const parsed = parseQuickly(manyZones(2000, 'FREQ=YEARLY;BYMONTH=1;BYMONTHDAY=1'));
      expect(parsed.events).toHaveLength(2000);
      // The first zones fit the budget; later ones fall back to the property zone.
      expect(parsed.events[0]?.checkIn).toBe('2026-05-31');
      expect(parsed.events[1999]?.checkIn).toBe('2026-06-01');
    });

    // ical.js searches year after year (up to the year 20000 without an UNTIL) for the first
    // day such rules match; that search must count against the budget too.
    it.each([
      ['by week number', 'FREQ=YEARLY;BYWEEKNO=1'],
      ['that never match', 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30;BYDAY=SU'],
    ])('bounds the work for many zones with yearly rules %s', (_name, rule) => {
      const parsed = parseQuickly(manyZones(2000, rule));
      expect(parsed.events).toHaveLength(2000);
      expect(parsed.events.every((event) => event.checkIn === '2026-06-01')).toBe(true);
    });
  });

  it.each([
    ['an HTML page', '<!doctype html><html><body>Sign in</body></html>'],
    ['an empty body', ''],
    ['a truncated calendar', 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:x\r\n'],
    ['a vCard', 'BEGIN:VCARD\r\nFN:Someone\r\nEND:VCARD\r\n'],
  ])('rejects %s as invalid_calendar', (_name, body) => {
    expect(() => parseCalendar(Buffer.from(body), 'UTC')).toThrow(FeedFetchError);
    try {
      parseCalendar(Buffer.from(body), 'UTC');
    } catch (error) {
      expect((error as FeedFetchError).code).toBe('invalid_calendar');
    }
  });

  it('accepts an empty calendar and a byte-order mark', () => {
    const parsed = parseCalendar(
      Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), calendar()]),
      'UTC',
    );
    expect(parsed).toEqual({ total: 0, events: [], ignored: 0, truncated: false });
  });
});
