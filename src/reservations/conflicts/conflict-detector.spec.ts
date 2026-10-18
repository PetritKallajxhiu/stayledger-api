import type { BookingChannel, ChannelKey, ExportDestination } from '@stayledger/contracts';
import {
  type DetectionEntry,
  detectConflicts,
  type ExportedFeed,
  findMirrors,
  isRangeCovered,
} from './conflict-detector.js';

type Options = Partial<Omit<DetectionEntry, 'id' | 'checkIn' | 'checkOut'>>;

/** The property's local date; every stay below is upcoming unless a test says otherwise. */
const TODAY = '2026-10-18';

/** A manual entry (no connection). */
function manual(
  id: string,
  checkIn: string,
  checkOut: string,
  options: Options = {},
): DetectionEntry {
  return {
    id,
    kind: 'reservation',
    status: 'confirmed',
    channel: 'direct',
    connectionId: null,
    imported: false,
    limitEcho: false,
    checkIn,
    checkOut,
    ...options,
  };
}

/** An entry imported from a calendar connection on `channel`. */
function imported(
  id: string,
  channel: ChannelKey,
  checkIn: string,
  checkOut: string,
  options: Options = {},
): DetectionEntry {
  return manual(id, checkIn, checkOut, {
    channel,
    connectionId: `conn-${channel}`,
    imported: true,
    ...options,
  });
}

/** Export feeds to these destinations, publishing blocks as well (the default). */
function feeds(...destinations: ExportDestination[]): ExportedFeed[] {
  return destinations.map((destination) => ({ destination, includeBlocks: true }));
}

const NO_FEEDS: ExportedFeed[] = [];

function keys(
  entries: DetectionEntry[],
  exportFeeds: ExportedFeed[] = NO_FEEDS,
  today = TODAY,
): string[] {
  return detectConflicts(entries, exportFeeds, today).map((conflict) => conflict.key);
}

describe('detectConflicts', () => {
  describe('overlaps', () => {
    it('finds nothing without entries or overlaps', () => {
      expect(detectConflicts([], NO_FEEDS, TODAY)).toEqual([]);
      expect(
        keys([manual('a', '2026-11-10', '2026-11-12'), manual('b', '2026-11-20', '2026-11-22')]),
      ).toEqual([]);
    });

    it('reports two overlapping reservations as a critical double booking', () => {
      const conflicts = detectConflicts(
        [
          imported('b', 'airbnb', '2026-11-12', '2026-11-16'),
          manual('a', '2026-11-10', '2026-11-14'),
        ],
        NO_FEEDS,
        TODAY,
      );
      expect(conflicts).toEqual([
        {
          key: 'a:b',
          type: 'double_booking',
          severity: 'critical',
          reservationIds: ['a', 'b'],
          channels: ['direct', 'airbnb'],
          overlapStart: '2026-11-12',
          overlapEnd: '2026-11-14',
          nights: 2,
        },
      ]);
    });

    it('treats checkout days as exclusive: back-to-back stays do not conflict', () => {
      expect(
        keys([manual('a', '2026-11-10', '2026-11-12'), manual('b', '2026-11-12', '2026-11-14')]),
      ).toEqual([]);
    });

    it('reports a reservation overlapping a block as a warning', () => {
      const [conflict] = detectConflicts(
        [
          manual('r', '2026-11-10', '2026-11-14', { channel: 'booking_com' }),
          manual('b', '2026-11-13', '2026-11-20', {
            kind: 'block',
            channel: null,
          }),
        ],
        NO_FEEDS,
        TODAY,
      );
      expect(conflict).toMatchObject({
        key: 'b:r',
        type: 'reservation_overlaps_block',
        severity: 'warning',
        reservationIds: ['b', 'r'],
        channels: [null, 'booking_com'],
        overlapStart: '2026-11-13',
        overlapEnd: '2026-11-14',
        nights: 1,
      });
    });

    it('ignores two overlapping blocks', () => {
      expect(
        keys([
          manual('a', '2026-11-10', '2026-11-14', { kind: 'block', channel: null }),
          imported('b', 'airbnb', '2026-11-12', '2026-11-16', { kind: 'block' }),
        ]),
      ).toEqual([]);
    });

    it('ignores overlaps between entries of the same calendar connection', () => {
      expect(
        keys([
          imported('a', 'vrbo', '2026-11-10', '2026-11-14'),
          imported('b', 'vrbo', '2026-11-12', '2026-11-16', { kind: 'block' }),
        ]),
      ).toEqual([]);
    });

    it('still compares two connections of the same platform', () => {
      expect(
        keys([
          imported('a', 'airbnb', '2026-11-10', '2026-11-14', { connectionId: 'listing-1' }),
          imported('b', 'airbnb', '2026-11-12', '2026-11-16', { connectionId: 'listing-2' }),
        ]),
      ).toEqual(['a:b']);
    });

    it('compares manual entries with each other', () => {
      expect(
        keys([manual('a', '2026-11-10', '2026-11-14'), manual('b', '2026-11-13', '2026-11-15')]),
      ).toEqual(['a:b']);
    });

    it('ignores cancelled entries', () => {
      expect(
        keys([
          manual('a', '2026-11-10', '2026-11-14'),
          manual('b', '2026-11-10', '2026-11-14', { status: 'cancelled' }),
        ]),
      ).toEqual([]);
    });

    it('counts tentative entries like confirmed ones', () => {
      const [conflict] = detectConflicts(
        [
          manual('a', '2026-11-10', '2026-11-14', { status: 'tentative' }),
          imported('b', 'vrbo', '2026-11-11', '2026-11-12', { status: 'tentative' }),
        ],
        NO_FEEDS,
        TODAY,
      );
      expect(conflict?.type).toBe('double_booking');
      expect(conflict?.nights).toBe(1);
    });

    it('reports every overlapping pair, ordered by overlap start', () => {
      const conflicts = detectConflicts(
        [
          manual('long', '2026-11-01', '2026-11-30'),
          imported('late', 'airbnb', '2026-11-20', '2026-11-22'),
          imported('early', 'booking_com', '2026-11-03', '2026-11-05'),
          manual('after', '2026-11-30', '2026-12-02'),
        ],
        NO_FEEDS,
        TODAY,
      );
      expect(conflicts.map((c) => [c.key, c.overlapStart, c.overlapEnd])).toEqual([
        ['early:long', '2026-11-03', '2026-11-05'],
        ['late:long', '2026-11-20', '2026-11-22'],
      ]);
    });

    it('ignores overlaps that are entirely in the past', () => {
      const entries = [
        manual('a', '2026-10-10', '2026-10-15'),
        imported('b', 'airbnb', '2026-10-12', '2026-10-18'),
        imported('c', 'vrbo', '2026-10-14', '2026-10-20'),
      ];
      // a/b ended on the 15th; a/c on the 15th; b/c ends today, the 18th (checkout day).
      expect(keys(entries)).toEqual([]);
      // A day earlier, b/c still had a night to go.
      expect(keys(entries, NO_FEEDS, '2026-10-17')).toEqual(['b:c']);
    });

    it('reports an overlap that started in the past but is not over', () => {
      const [conflict] = detectConflicts(
        [
          manual('a', '2026-10-10', '2026-10-20'),
          imported('b', 'airbnb', '2026-10-15', '2026-10-25'),
        ],
        NO_FEEDS,
        TODAY,
      );
      // The whole overlap is reported, including the nights already past.
      expect(conflict).toMatchObject({
        key: 'a:b',
        overlapStart: '2026-10-15',
        overlapEnd: '2026-10-20',
        nights: 5,
      });
    });

    it('produces the same keys whatever the input order', () => {
      const entries = [
        manual('x9', '2026-11-10', '2026-11-14'),
        imported('a1', 'airbnb', '2026-11-12', '2026-11-13'),
        manual('m5', '2026-11-13', '2026-11-18', { kind: 'block', channel: null }),
      ];
      expect(keys([...entries].reverse())).toEqual(keys(entries));
      expect(keys(entries)).toEqual(['a1:x9', 'm5:x9']);
    });
  });

  describe('echoes of our export feeds', () => {
    it('without an export feed, identical dates on two platforms are a double booking', () => {
      expect(
        keys([
          manual('direct', '2026-11-10', '2026-11-14'),
          imported('airbnb', 'airbnb', '2026-11-10', '2026-11-14'),
        ]),
      ).toEqual(['airbnb:direct']);
    });

    it('ignores an exact mirror of an exported stay', () => {
      const entries = [
        manual('direct', '2026-11-10', '2026-11-14'),
        imported('echo', 'airbnb', '2026-11-10', '2026-11-14', { kind: 'block' }),
      ];
      expect(keys(entries, feeds('airbnb'))).toEqual([]);
      expect([...findMirrors(entries, feeds('airbnb'))]).toEqual(['echo']);
    });

    it('ignores mirrors that the platform classifies as reservations', () => {
      expect(
        keys(
          [
            manual('direct', '2026-11-10', '2026-11-14'),
            imported('echo', 'booking_com', '2026-11-10', '2026-11-14'),
          ],
          feeds('booking_com'),
        ),
      ).toEqual([]);
    });

    it('treats an export feed for any platform as exported to every platform', () => {
      expect(
        keys(
          [
            manual('direct', '2026-11-10', '2026-11-14'),
            imported('echo', 'vrbo', '2026-11-10', '2026-11-14', { kind: 'block' }),
          ],
          feeds('any'),
        ),
      ).toEqual([]);
    });

    it('does not treat entries as mirrors when the feed goes to another platform', () => {
      expect(
        keys(
          [
            manual('direct', '2026-11-10', '2026-11-14'),
            imported('airbnb', 'airbnb', '2026-11-10', '2026-11-14', { kind: 'block' }),
          ],
          feeds('booking_com'),
        ),
      ).toEqual(['airbnb:direct']);
    });

    it('ignores a merged mirror covering two adjacent stays from other channels', () => {
      const entries = [
        manual('direct', '2026-11-10', '2026-11-12'),
        imported('booking', 'booking_com', '2026-11-12', '2026-11-15'),
        imported('echo', 'airbnb', '2026-11-10', '2026-11-15', { kind: 'block' }),
      ];
      expect(keys(entries, feeds('airbnb'))).toEqual([]);
    });

    it('reports an imported entry that extends beyond the exported stays', () => {
      const conflicts = detectConflicts(
        [
          manual('direct', '2026-11-10', '2026-11-14'),
          imported('airbnb', 'airbnb', '2026-11-10', '2026-11-16', { kind: 'block' }),
        ],
        feeds('airbnb'),
        TODAY,
      );
      expect(conflicts).toMatchObject([
        {
          key: 'airbnb:direct',
          type: 'reservation_overlaps_block',
          overlapStart: '2026-11-10',
          overlapEnd: '2026-11-14',
          nights: 4,
        },
      ]);
    });

    it('reports an imported entry when the exported stays leave a gap', () => {
      expect(
        keys(
          [
            manual('d1', '2026-11-10', '2026-11-12'),
            manual('d2', '2026-11-13', '2026-11-15'),
            imported('airbnb', 'airbnb', '2026-11-10', '2026-11-15', { kind: 'block' }),
          ],
          feeds('airbnb'),
        ),
      ).toEqual(['airbnb:d1', 'airbnb:d2']);
    });

    it('only counts entries from other channels as covering', () => {
      expect(
        keys(
          [
            imported('a', 'vrbo', '2026-11-10', '2026-11-14', { connectionId: 'listing-1' }),
            imported('b', 'vrbo', '2026-11-10', '2026-11-14', { connectionId: 'listing-2' }),
          ],
          feeds('vrbo'),
        ),
      ).toEqual(['a:b']);
    });

    it('does not let cancelled entries cover an imported entry', () => {
      expect(
        keys(
          [
            manual('gone', '2026-11-10', '2026-11-14', { status: 'cancelled' }),
            manual('short', '2026-11-11', '2026-11-12', { channel: 'vrbo' }),
            imported('airbnb', 'airbnb', '2026-11-10', '2026-11-14', { kind: 'block' }),
          ],
          feeds('airbnb'),
        ),
      ).toEqual(['airbnb:short']);
    });

    it('never treats manual entries as mirrors', () => {
      expect(
        keys(
          [
            imported('booking', 'booking_com', '2026-11-10', '2026-11-14'),
            manual('manual', '2026-11-10', '2026-11-14', { channel: 'airbnb' }),
          ],
          feeds('airbnb'),
        ),
      ).toEqual(['booking:manual']);
    });

    it('still reports conflicts between the stays a mirror covers', () => {
      const conflicts = detectConflicts(
        [
          manual('direct', '2026-11-10', '2026-11-14'),
          imported('booking', 'booking_com', '2026-11-12', '2026-11-16'),
          imported('echo', 'airbnb', '2026-11-10', '2026-11-16', { kind: 'block' }),
        ],
        feeds('airbnb'),
        TODAY,
      );
      expect(conflicts.map((c) => [c.key, c.type])).toEqual([['booking:direct', 'double_booking']]);
    });

    it('never treats Airbnb bookings as mirrors, since Airbnb echoes as blocks', () => {
      // An Airbnb guest booked dates that were already sold directly: the
      // classic iCal-lag double booking, even with a feed to Airbnb.
      const conflicts = detectConflicts(
        [
          manual('direct', '2026-11-10', '2026-11-14'),
          imported('reserved', 'airbnb', '2026-11-10', '2026-11-14'),
        ],
        feeds('airbnb'),
        TODAY,
      );
      expect(conflicts.map((c) => [c.key, c.type])).toEqual([
        ['direct:reserved', 'double_booking'],
      ]);
    });

    it('treats a date-only platform matching an Airbnb booking as its echo', () => {
      expect(
        keys(
          [
            imported('airbnb', 'airbnb', '2026-11-10', '2026-11-14'),
            imported('booking', 'booking_com', '2026-11-10', '2026-11-14'),
          ],
          feeds('airbnb', 'booking_com'),
        ),
      ).toEqual([]);
    });

    it('treats identical entries on two exported date-only platforms as echoes of each other', () => {
      // Dates alone cannot tell which platform holds the original; with export
      // feeds to both, the rule favours avoiding a false alarm.
      expect(
        keys(
          [
            imported('vrbo', 'vrbo', '2026-11-10', '2026-11-14'),
            imported('booking', 'booking_com', '2026-11-10', '2026-11-14'),
          ],
          feeds('vrbo', 'booking_com'),
        ),
      ).toEqual([]);
    });

    it('keeps echoes of a removed calendar connection as echoes', () => {
      // Removing a connection detaches its past entries, which stay imported.
      const entries = [
        manual('direct', '2026-09-10', '2026-09-14'),
        imported('echo', 'booking_com', '2026-09-10', '2026-09-14', { connectionId: null }),
      ];
      // Judged on a day the stays were still upcoming, so the echo rule decides.
      expect(keys(entries, feeds('booking_com'), '2026-09-01')).toEqual([]);
      expect([...findMirrors(entries, feeds('booking_com'))]).toEqual(['echo']);
    });

    it('only lets blocks cover when the feed publishes blocks', () => {
      const entries = [
        manual('owner', '2026-11-10', '2026-11-14', { kind: 'block', channel: null }),
        imported('booking', 'booking_com', '2026-11-10', '2026-11-14'),
      ];
      const bookingsOnly: ExportedFeed[] = [{ destination: 'booking_com', includeBlocks: false }];
      // The platform never received the block, so its booking on those nights is real.
      expect(keys(entries, bookingsOnly)).toEqual(['booking:owner']);
      expect(keys(entries, feeds('booking_com'))).toEqual([]);
      // Any feed that reaches the platform with blocks is enough.
      expect(keys(entries, [...bookingsOnly, ...feeds('any')])).toEqual([]);
    });

    it('always treats copies of our limit block as mirrors', () => {
      // Booking.com re-published the "Not available" block that closes the rest
      // of the year; nothing of ours covers it, so only the flag identifies it.
      const limitCopy = imported('limit', 'booking_com', '2026-10-18', '2027-01-01', {
        limitEcho: true,
      });
      const entries = [manual('direct', '2026-11-10', '2026-11-14'), limitCopy];
      expect(keys(entries, feeds('booking_com'))).toEqual([]);
      expect([...findMirrors(entries, feeds('booking_com'))]).toEqual(['limit']);
      // Also once the feed is gone: the flag never expires on its own.
      expect([...findMirrors(entries, NO_FEEDS)]).toEqual(['limit']);
      // Without the flag the same entry is a double booking with every stay it spans.
      expect(keys([entries[0]!, { ...limitCopy, limitEcho: false }], feeds('booking_com'))).toEqual(
        ['direct:limit'],
      );
    });

    it('ignores flagged limit copies even when they are Airbnb blocks', () => {
      expect(
        keys(
          [
            manual('direct', '2026-11-10', '2026-11-14'),
            imported('limit', 'airbnb', '2026-11-01', '2027-01-01', {
              kind: 'block',
              limitEcho: true,
            }),
          ],
          feeds('any'),
        ),
      ).toEqual([]);
    });

    it('never lets a limit copy vouch for a genuine stay inside it', () => {
      // A genuine Vrbo booking imported before enforcement began lies inside the
      // Booking.com copy of our limit block. The copy is an echo, the booking is not.
      const limitCopy = imported('limit', 'booking_com', '2026-10-18', '2027-01-01', {
        limitEcho: true,
      });
      const vrbo = imported('vrbo', 'vrbo', '2026-11-01', '2026-11-05');
      expect([...findMirrors([limitCopy, vrbo], feeds('any'))]).toEqual(['limit']);
      expect([...findMirrors([limitCopy, vrbo], feeds('booking_com', 'vrbo'))]).toEqual(['limit']);
    });

    it('still reports a double booking inside an Airbnb copy of the limit block', () => {
      const entries = [
        imported('airbnb-limit', 'airbnb', '2026-10-18', '2027-01-01', {
          kind: 'block',
          limitEcho: true,
        }),
        imported('booking', 'booking_com', '2026-11-01', '2026-11-05'),
        imported('guest', 'airbnb', '2026-11-02', '2026-11-04'),
      ];
      expect(keys(entries, feeds('airbnb', 'booking_com'))).toEqual(['booking:guest']);
    });

    it('lets reservations cover whatever the feed publishes', () => {
      expect(
        keys(
          [
            manual('direct', '2026-11-10', '2026-11-14'),
            imported('echo', 'booking_com', '2026-11-10', '2026-11-14'),
          ],
          [{ destination: 'booking_com', includeBlocks: false }],
        ),
      ).toEqual([]);
    });
  });
});

describe('isRangeCovered', () => {
  const range = { start: '2026-11-10', end: '2026-11-15' };
  const r = (start: string, end: string) => ({ start, end });

  it('accepts an exact or larger interval', () => {
    expect(isRangeCovered(range, [r('2026-11-10', '2026-11-15')])).toBe(true);
    expect(isRangeCovered(range, [r('2026-11-01', '2026-11-30')])).toBe(true);
  });

  it('accepts adjacent and overlapping intervals in any order', () => {
    expect(
      isRangeCovered(range, [r('2026-11-12', '2026-11-15'), r('2026-11-10', '2026-11-12')]),
    ).toBe(true);
    expect(
      isRangeCovered(range, [r('2026-11-09', '2026-11-13'), r('2026-11-11', '2026-11-16')]),
    ).toBe(true);
  });

  it('rejects gaps and uncovered edges', () => {
    expect(isRangeCovered(range, [])).toBe(false);
    expect(
      isRangeCovered(range, [r('2026-11-10', '2026-11-12'), r('2026-11-13', '2026-11-15')]),
    ).toBe(false);
    expect(isRangeCovered(range, [r('2026-11-11', '2026-11-15')])).toBe(false);
    expect(isRangeCovered(range, [r('2026-11-10', '2026-11-14')])).toBe(false);
  });

  it('ignores intervals outside the range', () => {
    expect(
      isRangeCovered(range, [r('2026-11-01', '2026-11-10'), r('2026-11-15', '2026-11-20')]),
    ).toBe(false);
  });
});

describe('findMirrors', () => {
  it('needs a connection and a platform channel', () => {
    const channel: BookingChannel = 'direct';
    expect(
      findMirrors(
        [
          manual('m', '2026-11-10', '2026-11-14', { channel: 'airbnb' }),
          imported('x', 'airbnb', '2026-11-10', '2026-11-14', { channel }),
          manual('cover', '2026-11-10', '2026-11-14', { channel: 'vrbo' }),
        ],
        feeds('any'),
      ),
    ).toEqual(new Set());
  });
});
