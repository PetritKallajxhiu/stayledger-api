import type { ChannelKey } from '@stayledger/contracts';
import { readFileSync } from 'node:fs';
import { airbnbReservationCode, classifyEvent } from './event-classifier.js';
import { interpretFeed } from './feed-interpreter.js';
import type { ParsedEvent } from './ics-parser.js';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));

function event(overrides: Partial<ParsedEvent> = {}): ParsedEvent {
  return {
    uid: 'abc@example.org',
    checkIn: '2026-11-01',
    checkOut: '2026-11-04',
    summary: 'Reserved',
    description: null,
    status: 'confirmed',
    ...overrides,
  };
}

describe('classifyEvent', () => {
  describe('airbnb', () => {
    it('treats "Reserved" as a reservation with the confirmation code, never keeping the description', () => {
      const classified = classifyEvent(
        event({
          summary: 'Reserved',
          description:
            'Reservation URL: https://www.airbnb.com/hosting/reservations/details/HMQ8Z5W2RT\nPhone Number (Last 4 Digits): 4821',
        }),
        'airbnb',
      );
      expect(classified).toEqual({
        uid: 'abc@example.org',
        checkIn: '2026-11-01',
        checkOut: '2026-11-04',
        kind: 'reservation',
        status: 'confirmed',
        blockReason: null,
        externalRef: 'HMQ8Z5W2RT',
        feedSummary: 'Reserved',
      });
      expect(JSON.stringify(classified)).not.toContain('4821');
    });

    it.each(['Airbnb (Not available)', 'Not available', 'Blocked by host'])(
      'treats "%s" as a platform block',
      (summary) => {
        expect(classifyEvent(event({ summary }), 'airbnb')).toMatchObject({
          kind: 'block',
          blockReason: 'platform_block',
          externalRef: null,
          feedSummary: summary,
        });
      },
    );
  });

  describe('vrbo', () => {
    it.each([
      ['Reserved', 'reservation', 'confirmed'],
      ['Tentative', 'reservation', 'tentative'],
      ['Blocked', 'block', 'confirmed'],
      ['Unavailable', 'block', 'confirmed'],
    ] as const)('treats "%s" as %s (%s)', (summary, kind, status) => {
      expect(classifyEvent(event({ summary }), 'vrbo')).toMatchObject({ kind, status });
    });
  });

  it.each<ChannelKey>([
    'booking_com',
    'agoda',
    'expedia',
    'holidu',
    'hipcamp',
    'plum_guide',
    'glamping_hub',
  ])('treats every %s event as a reservation (date-only feed)', (channel) => {
    expect(classifyEvent(event({ summary: 'CLOSED - Not available' }), channel)).toMatchObject({
      kind: 'reservation',
      blockReason: null,
    });
  });

  it.each([
    ['Not available', 'block'],
    ['Unavailable', 'block'],
    ['Blocked', 'block'],
    ['Closed for maintenance', 'block'],
    ['Smith family', 'reservation'],
    [null, 'reservation'],
  ] as const)('classifies generic "%s" as %s', (summary, kind) => {
    expect(classifyEvent(event({ summary }), 'other')).toMatchObject({ kind });
  });

  it('marks STATUS:CANCELLED events as cancelled on every channel', () => {
    expect(classifyEvent(event({ status: 'cancelled' }), 'airbnb')?.status).toBe('cancelled');
    expect(
      classifyEvent(event({ status: 'cancelled', summary: 'Tentative' }), 'vrbo')?.status,
    ).toBe('cancelled');
  });

  it('ignores our own exported events echoed back by a platform', () => {
    expect(classifyEvent(event({ uid: '6650f3c0a1b2@stayledger.app' }), 'airbnb')).toBeNull();
    expect(classifyEvent(event({ uid: 'LIMIT-X-2026@STAYLEDGER.APP' }), 'other')).toBeNull();
    expect(classifyEvent(event({ uid: 'demo-1@demo.stayledger.app' }), 'airbnb')).not.toBeNull();
  });

  it('truncates long summaries to 200 characters', () => {
    const classified = classifyEvent(event({ summary: 'x'.repeat(300) }), 'other');
    expect(classified?.feedSummary).toHaveLength(200);
  });
});

describe('airbnbReservationCode', () => {
  it('reads current and legacy reservation links', () => {
    expect(
      airbnbReservationCode('https://www.airbnb.com/hosting/reservations/details/hm4kx2pq9z'),
    ).toBe('HM4KX2PQ9Z');
    expect(
      airbnbReservationCode('https://www.airbnb.com/reservation/itinerary?code=HMABCDEF12'),
    ).toBe('HMABCDEF12');
    expect(airbnbReservationCode('Phone Number (Last 4 Digits): 4821')).toBeNull();
    expect(airbnbReservationCode(null)).toBeNull();
  });
});

describe('interpretFeed', () => {
  it('classifies the Airbnb fixture and drops our echoed export event', () => {
    const feed = interpretFeed(fixture('airbnb.ics'), 'airbnb', 'Europe/Amsterdam');
    expect(feed.total).toBe(5);
    expect(feed.ignored).toBe(1);
    expect(feed.events.map((e) => [e.kind, e.externalRef])).toEqual([
      ['reservation', 'HMQ8Z5W2RT'],
      ['block', null],
      ['block', null],
      ['reservation', 'HM4KX2PQ9Z'],
    ]);
  });

  it('classifies the Vrbo and Booking.com fixtures', () => {
    const vrbo = interpretFeed(fixture('vrbo.ics'), 'vrbo', 'Europe/Lisbon');
    expect(vrbo.events.map((e) => [e.kind, e.status])).toEqual([
      ['reservation', 'confirmed'],
      ['reservation', 'tentative'],
      ['block', 'confirmed'],
      ['reservation', 'cancelled'],
    ]);
    const booking = interpretFeed(fixture('booking-com.ics'), 'booking_com', 'Europe/Paris');
    expect(booking.events.every((e) => e.kind === 'reservation')).toBe(true);
  });
});
