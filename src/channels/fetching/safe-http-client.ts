import http, { type IncomingMessage, type OutgoingHttpHeaders } from 'node:http';
import https from 'node:https';
import type { LookupFunction } from 'node:net';
import { Transform, Writable, type Duplex, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import { guardedLookup } from './address-policy.js';
import { errorCodeForStatus, FeedFetchError } from './feed-fetch-error.js';
import { bareHostname, FeedUrlError, normalizeFeedUrl } from './feed-url.js';

export const FEED_USER_AGENT = 'StayledgerCalendarSync/1.0 (+https://stayledger.app/integrations)';

export interface SafeHttpClientOptions {
  allowPrivate: boolean;
  connectTimeoutMs: number;
  totalTimeoutMs: number;
  maxBytes: number;
  maxRedirects: number;
  /** Replaces the DNS-validating lookup; tests only. */
  lookup?: LookupFunction;
}

export const DEFAULT_FETCH_LIMITS = {
  connectTimeoutMs: 5_000,
  totalTimeoutMs: 20_000,
  maxBytes: 5 * 1024 * 1024,
  maxRedirects: 3,
} as const;

export interface ConditionalRequest {
  etag: string | null;
  lastModified: string | null;
}

export type HttpFetchResult =
  | { notModified: true; httpStatus: 304 }
  | {
      notModified: false;
      httpStatus: number;
      body: Buffer;
      etag: string | null;
      lastModified: string | null;
    };

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const DNS_ERRORS = new Set([
  'ENOTFOUND',
  'EAI_AGAIN',
  'EAI_FAIL',
  'EAI_NODATA',
  'EAI_NONAME',
  'ENODATA',
]);
const TIMEOUT_ERRORS = new Set(['ETIMEDOUT', 'ESOCKETTIMEDOUT', 'ABORT_ERR']);
const CONNECTION_ERRORS = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ECONNABORTED',
  'EHOSTUNREACH',
  'EHOSTDOWN',
  'ENETUNREACH',
  'ENETDOWN',
  'EPIPE',
  'EADDRNOTAVAIL',
]);

function errorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : '';
}

/** Translates transport-level failures into the categories members see. */
export function toFeedFetchError(error: unknown, timedOut: boolean): FeedFetchError {
  if (error instanceof FeedFetchError) return error;
  if (timedOut) return new FeedFetchError('timeout', null, { cause: error });
  const code = errorCode(error);
  if (DNS_ERRORS.has(code)) return new FeedFetchError('dns_failed', null, { cause: error });
  if (TIMEOUT_ERRORS.has(code)) return new FeedFetchError('timeout', null, { cause: error });
  if (/CERT|^ERR_TLS|^ERR_SSL|^EPROTO$/.test(code))
    return new FeedFetchError('tls_error', null, { cause: error });
  if (CONNECTION_ERRORS.has(code))
    return new FeedFetchError('connection_failed', null, { cause: error });
  if (code.startsWith('Z_') || code.startsWith('ERR_ZLIB') || code.startsWith('HPE_'))
    return new FeedFetchError('http_error', null, { cause: error });
  return new FeedFetchError('internal', null, { cause: error });
}

function byteLimit(maxBytes: number): Transform {
  let total = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      total += chunk.length;
      if (total > maxBytes) callback(new FeedFetchError('too_large'));
      else callback(null, chunk);
    },
  });
}

function decoderFor(encoding: string | undefined): Duplex | null {
  const value = (encoding ?? '').trim().toLowerCase();
  if (value === '' || value === 'identity') return null;
  if (value === 'gzip' || value === 'x-gzip') return createGunzip();
  if (value === 'deflate') return createInflate();
  if (value === 'br') return createBrotliDecompress();
  throw new FeedFetchError('http_error');
}

function singleHeader(value: string | string[] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  return first?.trim() ? first.trim() : null;
}

/**
 * Minimal GET client for untrusted calendar URLs (SSRF-safe):
 * DNS answers are validated and pinned, redirects are followed manually and
 * re-validated, connect and total time are bounded, and the body is capped
 * before and after decompression.
 */
export class SafeHttpClient {
  private readonly lookup: LookupFunction;

  constructor(private readonly options: SafeHttpClientOptions) {
    this.lookup = options.lookup ?? guardedLookup(options.allowPrivate);
  }

  async get(url: URL, conditional: ConditionalRequest): Promise<HttpFetchResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.options.totalTimeoutMs);
    try {
      let current = url;
      for (let redirects = 0; ; redirects += 1) {
        const response = await this.request(current, conditional, controller.signal);
        const status = response.statusCode ?? 0;
        if (REDIRECT_STATUSES.has(status)) {
          response.destroy();
          if (redirects >= this.options.maxRedirects)
            throw new FeedFetchError('too_many_redirects', status);
          current = this.redirectTarget(current, response.headers.location, status);
          continue;
        }
        if (status === 304) {
          response.destroy();
          if (!conditional.etag && !conditional.lastModified)
            throw new FeedFetchError('http_error', status);
          return { notModified: true, httpStatus: 304 };
        }
        if (status < 200 || status >= 300) {
          response.destroy();
          throw new FeedFetchError(errorCodeForStatus(status), status);
        }
        const body = await this.readBody(response);
        return {
          notModified: false,
          httpStatus: status,
          body,
          etag: singleHeader(response.headers.etag),
          lastModified: singleHeader(response.headers['last-modified']),
        };
      }
    } catch (error) {
      throw toFeedFetchError(error, controller.signal.aborted);
    } finally {
      clearTimeout(timer);
    }
  }

  private redirectTarget(current: URL, location: string | undefined, status: number): URL {
    if (!location) throw new FeedFetchError('http_error', status);
    let next: URL;
    try {
      next = new URL(location, current);
    } catch {
      throw new FeedFetchError('http_error', status);
    }
    try {
      return normalizeFeedUrl(next.toString(), { allowPrivate: this.options.allowPrivate });
    } catch (error) {
      if (error instanceof FeedUrlError) throw new FeedFetchError(error.code, status);
      throw error;
    }
  }

  private request(
    url: URL,
    conditional: ConditionalRequest,
    signal: AbortSignal,
  ): Promise<IncomingMessage> {
    const headers: OutgoingHttpHeaders = {
      'user-agent': FEED_USER_AGENT,
      accept: 'text/calendar, text/plain;q=0.9, */*;q=0.5',
      'accept-encoding': 'gzip, deflate, br',
    };
    if (conditional.etag) headers['if-none-match'] = conditional.etag;
    if (conditional.lastModified) headers['if-modified-since'] = conditional.lastModified;
    const transport = url.protocol === 'https:' ? https : http;

    return new Promise((resolve, reject) => {
      const request = transport.request(
        {
          protocol: url.protocol,
          hostname: bareHostname(url),
          port: url.port || undefined,
          path: `${url.pathname}${url.search}`,
          method: 'GET',
          headers,
          agent: false,
          lookup: this.lookup,
          signal,
        },
        resolve,
      );
      request.once('socket', (socket) => {
        if (!socket.connecting) return;
        const connectTimer = setTimeout(
          () => request.destroy(new FeedFetchError('timeout')),
          this.options.connectTimeoutMs,
        );
        const clear = () => clearTimeout(connectTimer);
        socket.once('connect', clear);
        socket.once('close', clear);
      });
      request.once('error', reject);
      request.end();
    });
  }

  private async readBody(response: IncomingMessage): Promise<Buffer> {
    const { maxBytes } = this.options;
    const declared = Number(response.headers['content-length']);
    if (Number.isFinite(declared) && declared > maxBytes) {
      response.destroy();
      throw new FeedFetchError('too_large', response.statusCode ?? null);
    }
    const chunks: Buffer[] = [];
    const sink = new Writable({
      write(chunk: Buffer, _encoding, callback) {
        chunks.push(chunk);
        callback();
      },
    });
    const decoder = decoderFor(singleHeader(response.headers['content-encoding']) ?? undefined);
    const stages: (Readable | Duplex | Writable)[] = decoder
      ? [response, byteLimit(maxBytes), decoder, byteLimit(maxBytes), sink]
      : [response, byteLimit(maxBytes), sink];
    await pipeline(stages);
    return Buffer.concat(chunks);
  }
}
