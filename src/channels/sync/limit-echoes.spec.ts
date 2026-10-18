import { isLimitEcho, receivesOurFeeds } from './limit-echoes.js';

/** Enforcement active on 18 October: closed until the end of the year. */
const LIMIT = { start: '2026-10-18', end: '2027-01-01' };

const event = (
  checkIn: string,
  checkOut: string,
  kind: 'reservation' | 'block' = 'reservation',
) => ({
  kind,
  checkIn,
  checkOut,
});

describe('receivesOurFeeds', () => {
  it('matches a feed for the platform or for any platform', () => {
    expect(receivesOurFeeds('booking_com', ['booking_com'])).toBe(true);
    expect(receivesOurFeeds('booking_com', ['airbnb', 'any'])).toBe(true);
    expect(receivesOurFeeds('booking_com', ['airbnb', 'vrbo'])).toBe(false);
    expect(receivesOurFeeds('booking_com', [])).toBe(false);
  });
});

describe('isLimitEcho', () => {
  it('recognises a copy of the whole closed range', () => {
    expect(isLimitEcho(event('2026-10-18', '2027-01-01'), 'booking_com', LIMIT)).toBe(true);
  });

  it('recognises a copy by its end, also when it starts before today or later in the range', () => {
    // Shown since enforcement began yesterday, or merged with unavailable dates before it.
    expect(isLimitEcho(event('2026-10-17', '2027-01-01'), 'booking_com', LIMIT)).toBe(true);
    expect(isLimitEcho(event('2026-12-01', '2027-01-01', 'block'), 'vrbo', LIMIT)).toBe(true);
  });

  it('does not take a stay inside the closed range for a copy', () => {
    // A short booking taken during the platform's sync lag is far more likely genuine.
    expect(isLimitEcho(event('2026-11-01', '2026-11-03'), 'booking_com', LIMIT)).toBe(false);
    expect(isLimitEcho(event('2026-11-01', '2026-11-03'), 'vrbo', LIMIT)).toBe(false);
    expect(isLimitEcho(event('2026-10-20', '2026-12-31'), 'agoda', LIMIT)).toBe(false);
  });

  it('ignores events running into next year', () => {
    expect(isLimitEcho(event('2026-12-28', '2027-01-03'), 'booking_com', LIMIT)).toBe(false);
  });

  it('never takes an Airbnb booking for a copy, but does take an Airbnb block', () => {
    expect(isLimitEcho(event('2026-11-01', '2027-01-01'), 'airbnb', LIMIT)).toBe(false);
    expect(isLimitEcho(event('2026-10-18', '2027-01-01', 'block'), 'airbnb', LIMIT)).toBe(true);
  });

  it('needs enforcement to be active', () => {
    expect(isLimitEcho(event('2026-10-18', '2027-01-01'), 'booking_com', null)).toBe(false);
  });
});
