import { interpretFeed } from '../ical/feed-interpreter.js';
import { demoFeedBody, DEMO_SCENARIOS, isDemoUrl, parseDemoUrl } from './demo-feeds.js';
import { FeedFetchError } from './feed-fetch-error.js';

const TODAY = '2026-10-18';

function stays(url: string, channel: Parameters<typeof interpretFeed>[1]) {
  return interpretFeed(demoFeedBody(url, TODAY), channel, 'Europe/Amsterdam').events.map((e) => [
    e.checkIn,
    e.checkOut,
    e.kind,
    e.status,
  ]);
}

describe('demo feeds', () => {
  it('knows the four demo scenarios and their URLs', () => {
    expect(DEMO_SCENARIOS).toEqual(['canal', 'shoreditch', 'marais', 'lisbon']);
    expect(parseDemoUrl('demo://canal/airbnb')).toEqual({ scenario: 'canal', channel: 'airbnb' });
    expect(parseDemoUrl('demo://canal/vrbo')).toBeNull();
    expect(parseDemoUrl('demo://atlantis/airbnb')).toBeNull();
    expect(parseDemoUrl('https://canal/airbnb')).toBeNull();
    expect(isDemoUrl('demo://canal/airbnb')).toBe(true);
    expect(isDemoUrl('https://www.airbnb.com/x.ics')).toBe(false);
  });

  it('generates the Canal House Loft Airbnb calendar relative to today', () => {
    expect(stays('demo://canal/airbnb', 'airbnb')).toEqual([
      ['2026-10-12', '2026-10-16', 'reservation', 'confirmed'],
      ['2026-10-21', '2026-10-24', 'reservation', 'confirmed'],
      ['2026-10-30', '2026-11-03', 'reservation', 'confirmed'],
      ['2026-11-17', '2026-11-20', 'reservation', 'confirmed'],
      ['2026-11-07', '2026-11-09', 'block', 'confirmed'],
    ]);
    const body = demoFeedBody('demo://canal/airbnb', TODAY).toString();
    expect(body).toContain('UID:demo-canal-airbnb-1@demo.stayledger.app');
    expect(body).toContain('SUMMARY:Airbnb (Not available)');
    const airbnb = interpretFeed(demoFeedBody('demo://canal/airbnb', TODAY), 'airbnb', 'UTC');
    expect(airbnb.events[0]?.externalRef).toMatch(/^HMDEMO\d{4}$/);
  });

  it('generates Booking.com closures, Vrbo tentative holds and the Lisbon double booking', () => {
    expect(stays('demo://canal/booking_com', 'booking_com')).toEqual([
      ['2026-10-26', '2026-10-29', 'reservation', 'confirmed'],
      ['2026-11-27', '2026-12-01', 'reservation', 'confirmed'],
    ]);
    expect(stays('demo://shoreditch/vrbo', 'vrbo')).toEqual([
      ['2026-11-03', '2026-11-07', 'reservation', 'confirmed'],
      ['2026-12-02', '2026-12-05', 'reservation', 'tentative'],
    ]);
    expect(stays('demo://lisbon/vrbo', 'vrbo')).toEqual([
      ['2026-10-25', '2026-10-28', 'reservation', 'confirmed'],
    ]);
    expect(stays('demo://lisbon/airbnb', 'airbnb')[0]).toEqual([
      '2026-10-22',
      '2026-10-27',
      'reservation',
      'confirmed',
    ]);
  });

  it('is stable within a day so unchanged demo feeds are not re-imported', () => {
    expect(demoFeedBody('demo://marais/airbnb', TODAY)).toEqual(
      demoFeedBody('demo://marais/airbnb', TODAY),
    );
  });

  it('fails the Lisbon Holidu feed like a removed listing', () => {
    expect(() => demoFeedBody('demo://lisbon/holidu', TODAY)).toThrow(FeedFetchError);
    try {
      demoFeedBody('demo://lisbon/holidu', TODAY);
    } catch (error) {
      expect(error).toMatchObject({ code: 'http_not_found', httpStatus: 404 });
    }
  });
});
