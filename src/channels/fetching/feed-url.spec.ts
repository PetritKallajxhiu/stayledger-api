import { FeedUrlError, normalizeFeedUrl, urlHint } from './feed-url.js';

const strict = { allowPrivate: false };
const permissive = { allowPrivate: true };

function rejection(input: string, policy = strict): FeedUrlError {
  try {
    normalizeFeedUrl(input, policy);
  } catch (error) {
    if (error instanceof FeedUrlError) return error;
    throw error;
  }
  throw new Error(`${input} was accepted`);
}

describe('normalizeFeedUrl', () => {
  it('accepts platform export links and trims them', () => {
    expect(
      normalizeFeedUrl('  https://www.airbnb.com/calendar/ical/123456.ics?s=abc123  ', strict).href,
    ).toBe('https://www.airbnb.com/calendar/ical/123456.ics?s=abc123');
    expect(normalizeFeedUrl('https://ical.booking.com/v1/export?t=0f9e8d', strict).host).toBe(
      'ical.booking.com',
    );
  });

  it('rewrites webcal:// to https:// and drops fragments', () => {
    expect(normalizeFeedUrl('WEBCAL://www.vrbo.com/icalendar/abc.ics#x', strict).href).toBe(
      'https://www.vrbo.com/icalendar/abc.ics',
    );
  });

  it.each([
    ['http://www.airbnb.com/calendar/ical/1.ics', 'https://'],
    ['ftp://example.com/cal.ics', 'https://'],
    ['demo://canal/airbnb', 'https://'],
    ['javascript:alert(1)', 'https://'],
    ['https://user:secret@example.com/cal.ics', 'user name or password'],
    ['https://example.com:8443/cal.ics', 'standard https port'],
    ['not a url', 'spaces'],
    ['https://exa mple.com/cal.ics', 'spaces'],
    ['https://example.com\\@evil.com/cal.ics', 'not allowed'],
    ['', 'Paste'],
  ])('rejects %s', (input, message) => {
    const error = rejection(input);
    expect(error.code).toBe('invalid_url');
    expect(error.message).toContain(message);
  });

  it('rejects links longer than 2048 characters', () => {
    expect(rejection(`https://example.com/${'a'.repeat(2048)}`).message).toContain('2048');
  });

  it.each([
    'https://127.0.0.1/cal.ics',
    'https://10.0.0.8/cal.ics',
    'https://169.254.169.254/latest/meta-data',
    'https://[::1]/cal.ics',
    'https://[fd00:ec2::254]/cal.ics',
    'https://2130706433/cal.ics',
    'https://0x7f.0.0.1/cal.ics',
    'https://8.8.8.8/cal.ics',
  ])('rejects the IP-literal host in %s', (input) => {
    expect(rejection(input).code).toBe('blocked_destination');
  });

  it('allows http, ports and IP literals only in allow-private mode', () => {
    expect(normalizeFeedUrl('http://127.0.0.1:4010/feed.ics', permissive).href).toBe(
      'http://127.0.0.1:4010/feed.ics',
    );
    expect(rejection('http://user:pw@127.0.0.1/feed.ics', permissive).code).toBe('invalid_url');
  });
});

describe('urlHint', () => {
  it('shows the host and the end of the path, never the query string', () => {
    expect(urlHint(new URL('https://www.airbnb.com/calendar/ical/98127f3a.ics?s=secret'))).toBe(
      'www.airbnb.com/…/3a.ics',
    );
    expect(urlHint(new URL('https://ical.booking.com/v1/export?t=secret'))).toBe(
      'ical.booking.com/…/export',
    );
    expect(urlHint(new URL('https://example.com/a.ics'))).toBe('example.com/a.ics');
    expect(urlHint(new URL('https://example.com/?token=secret'))).toBe('example.com');
  });
});
