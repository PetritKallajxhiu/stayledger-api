import ipaddr from 'ipaddr.js';

export const FEED_URL_MAX_LENGTH = 2048;

export interface FeedUrlPolicy {
  /** Development and tests only: allow http and IP-literal hosts (e.g. a local test server). */
  allowPrivate: boolean;
}

/** A calendar link we refuse to fetch. `message` is safe to show to the member who pasted it. */
export class FeedUrlError extends Error {
  constructor(
    readonly code: 'invalid_url' | 'blocked_destination',
    message: string,
  ) {
    super(message);
    this.name = 'FeedUrlError';
  }
}

// Whitespace, control characters and backslashes are read differently by different URL parsers.
// eslint-disable-next-line no-control-regex
const AMBIGUOUS_CHARACTERS = /[\s\\\u0000-\u001f\u007f]/;

function invalid(message: string): FeedUrlError {
  return new FeedUrlError('invalid_url', message);
}

/** Host without the brackets WHATWG URL keeps around IPv6 literals. */
export function bareHostname(url: URL): string {
  return url.hostname.replace(/^\[(.*)\]$/, '$1');
}

/**
 * Normalises a calendar link pasted by a member (or a redirect target) and
 * rejects anything the fetcher must not request: https only (`webcal://` is
 * rewritten), standard port, no credentials, no IP-literal hosts. DNS-level
 * checks happen at connection time, see `guardedLookup`.
 */
export function normalizeFeedUrl(input: string, policy: FeedUrlPolicy): URL {
  const trimmed = input.trim();
  if (!trimmed) throw invalid('Paste the calendar export link from the platform.');
  if (trimmed.length > FEED_URL_MAX_LENGTH)
    throw invalid(`The link is longer than ${FEED_URL_MAX_LENGTH} characters.`);
  if (AMBIGUOUS_CHARACTERS.test(trimmed))
    throw invalid('The link contains spaces or characters that are not allowed.');

  let url: URL;
  try {
    url = new URL(trimmed.replace(/^webcals?:\/\//i, 'https://'));
  } catch {
    throw invalid('This is not a valid link. Copy the calendar export link again.');
  }

  const allowedProtocol =
    url.protocol === 'https:' || (policy.allowPrivate && url.protocol === 'http:');
  if (!allowedProtocol) throw invalid('Calendar links must start with https://.');
  if (url.username || url.password)
    throw invalid('Links containing a user name or password are not accepted.');
  const host = bareHostname(url);
  if (!host) throw invalid('The link has no host name.');
  if (!policy.allowPrivate) {
    if (ipaddr.isValid(host))
      throw new FeedUrlError(
        'blocked_destination',
        'Links to IP addresses are not accepted. Use the calendar link from the platform.',
      );
    if (url.port !== '') throw invalid('Calendar links must use the standard https port.');
  }
  url.hash = '';
  return url;
}

/**
 * Non-secret description of a feed URL for display: the host and the last
 * characters of the path. Query strings (where most platforms put the secret)
 * are never included.
 */
export function urlHint(url: URL): string {
  const host = url.host.slice(0, 120);
  const path = url.pathname;
  if (path.length <= 1) return host;
  if (path.length <= 7) return `${host}${path}`;
  return `${host}/…/${path.slice(-6).replace(/^\/+/, '')}`;
}
