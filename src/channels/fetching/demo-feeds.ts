import { addDays, type ChannelKey, CHANNEL_KEYS, type IsoDate } from '@stayledger/contracts';
import { type IcsEvent, writeCalendar } from '../ical/ics-writer.js';
import { FeedFetchError } from './feed-fetch-error.js';

/**
 * Demo calendar feeds, generated in-process relative to "today" in the
 * property's time zone (D). Shared spec with the demo-workspace loader:
 * connection URLs have the form `demo://<scenario>/<channel>`.
 */

interface DemoStay {
  /** Offsets from D; `to` is the exclusive checkout. */
  from: number;
  to: number;
  summary: string;
  airbnbCode?: boolean;
}

type DemoFeed = { stays: DemoStay[] } | { failure: { code: 'http_not_found'; httpStatus: 404 } };

const reserved = (from: number, to: number): DemoStay => ({
  from,
  to,
  summary: 'Reserved',
  airbnbCode: true,
});
const airbnbBlock = (from: number, to: number): DemoStay => ({
  from,
  to,
  summary: 'Airbnb (Not available)',
});
const closed = (from: number, to: number): DemoStay => ({
  from,
  to,
  summary: 'CLOSED - Not available',
});
const vrbo = (summary: 'Reserved' | 'Tentative', from: number, to: number): DemoStay => ({
  from,
  to,
  summary,
});

const DEMO_FEEDS: Readonly<Record<string, Partial<Record<ChannelKey, DemoFeed>>>> = {
  canal: {
    airbnb: {
      stays: [
        reserved(-6, -2),
        reserved(3, 6),
        reserved(12, 16),
        reserved(30, 33),
        airbnbBlock(20, 22),
      ],
    },
    booking_com: { stays: [closed(8, 11), closed(40, 44)] },
  },
  shoreditch: {
    airbnb: {
      stays: [
        reserved(-10, -3),
        reserved(1, 5),
        reserved(9, 16),
        reserved(22, 29),
        reserved(35, 40),
      ],
    },
    vrbo: { stays: [vrbo('Reserved', 16, 20), vrbo('Tentative', 45, 48)] },
    booking_com: { stays: [closed(5, 9), closed(29, 33)] },
  },
  marais: {
    airbnb: { stays: [reserved(2, 7), reserved(18, 23)] },
    booking_com: { stays: [closed(10, 14)] },
  },
  lisbon: {
    airbnb: { stays: [reserved(4, 9), reserved(25, 30)] },
    // Deliberate two-night double booking with Airbnb [D+7, D+9).
    vrbo: { stays: [vrbo('Reserved', 7, 10)] },
    // Always fails like a feed whose listing was removed, so the UI can show a failing feed.
    holidu: { failure: { code: 'http_not_found', httpStatus: 404 } },
  },
};

export const DEMO_SCENARIOS = Object.keys(DEMO_FEEDS);

const DEMO_URL = /^demo:\/\/([a-z]+)\/([a-z_]+)$/;

export function isDemoUrl(url: string): boolean {
  return url.startsWith('demo://');
}

/** `{ scenario, channel }` for a known demo feed URL, otherwise `null`. */
export function parseDemoUrl(url: string): { scenario: string; channel: ChannelKey } | null {
  const match = DEMO_URL.exec(url);
  const scenario = match?.[1];
  const channel = CHANNEL_KEYS.find((key) => key === match?.[2]);
  if (!scenario || !channel || !DEMO_FEEDS[scenario]?.[channel]) return null;
  return { scenario, channel };
}

function airbnbDescription(code: string): string {
  return [
    `Reservation URL: https://www.airbnb.com/hosting/reservations/details/${code}`,
    'Phone Number (Last 4 Digits): 0000',
  ].join('\n');
}

/**
 * The calendar body a demo URL serves on `today`. Throws `FeedFetchError`
 * for the deliberately failing feed and for unknown demo URLs.
 */
export function demoFeedBody(url: string, today: IsoDate): Buffer {
  const parsed = parseDemoUrl(url);
  const feed = parsed ? DEMO_FEEDS[parsed.scenario]?.[parsed.channel] : undefined;
  if (!parsed || !feed) throw new FeedFetchError('http_not_found', 404);
  if ('failure' in feed) throw new FeedFetchError(feed.failure.code, feed.failure.httpStatus);

  const scenarioNumber = DEMO_SCENARIOS.indexOf(parsed.scenario) + 1;
  const stamp = new Date(`${today}T00:00:00Z`);
  const events: IcsEvent[] = feed.stays.map((stay, index) => ({
    uid: `demo-${parsed.scenario}-${parsed.channel}-${index + 1}@demo.stayledger.app`,
    stamp,
    start: addDays(today, stay.from),
    end: addDays(today, stay.to),
    summary: stay.summary,
    ...(stay.airbnbCode
      ? {
          description: airbnbDescription(
            `HMDEMO${scenarioNumber}${String(index + 1).padStart(3, '0')}`,
          ),
        }
      : {}),
  }));
  return Buffer.from(writeCalendar({ prodId: '-//Stayledger//Demo Calendar//EN', events }), 'utf8');
}
