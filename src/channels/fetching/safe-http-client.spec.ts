import {
  createServer,
  type IncomingHttpHeaders,
  type ServerResponse,
  type Server,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import { FeedFetchError } from './feed-fetch-error.js';
import { DEFAULT_FETCH_LIMITS, FEED_USER_AGENT, SafeHttpClient } from './safe-http-client.js';

type Handler = (res: ServerResponse, headers: IncomingHttpHeaders) => void;

const CALENDAR = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n';
const NO_VALIDATORS = { etag: null, lastModified: null };

describe('SafeHttpClient', () => {
  let server: Server;
  let base: string;
  const routes = new Map<string, Handler>();
  const seen: IncomingHttpHeaders[] = [];

  beforeAll(async () => {
    server = createServer((req, res) => {
      seen.push(req.headers);
      const handler = routes.get(req.url ?? '');
      if (handler) handler(res, req.headers);
      else res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    routes.clear();
    seen.length = 0;
  });

  const client = (overrides: Partial<ConstructorParameters<typeof SafeHttpClient>[0]> = {}) =>
    new SafeHttpClient({ ...DEFAULT_FETCH_LIMITS, allowPrivate: true, ...overrides });

  async function failure(promise: Promise<unknown>): Promise<FeedFetchError> {
    try {
      await promise;
    } catch (error) {
      if (error instanceof FeedFetchError) return error;
      throw error;
    }
    throw new Error('expected the fetch to fail');
  }

  it('fetches the body with validators and identifies itself', async () => {
    routes.set('/cal.ics', (res) =>
      res
        .writeHead(200, {
          'content-type': 'text/calendar',
          etag: '"v1"',
          'last-modified': 'Sat, 17 Oct 2026 10:00:00 GMT',
        })
        .end(CALENDAR),
    );
    const result = await client().get(new URL(`${base}/cal.ics`), NO_VALIDATORS);
    expect(result).toEqual({
      notModified: false,
      httpStatus: 200,
      body: Buffer.from(CALENDAR),
      etag: '"v1"',
      lastModified: 'Sat, 17 Oct 2026 10:00:00 GMT',
    });
    expect(seen[0]?.['user-agent']).toBe(FEED_USER_AGENT);
  });

  it('sends conditional headers and reports 304 as not modified', async () => {
    routes.set('/cal.ics', (res, headers) =>
      headers['if-none-match'] === '"v1"'
        ? res.writeHead(304).end()
        : res.writeHead(200).end(CALENDAR),
    );
    const result = await client().get(new URL(`${base}/cal.ics`), {
      etag: '"v1"',
      lastModified: 'Sat, 17 Oct 2026 10:00:00 GMT',
    });
    expect(result).toEqual({ notModified: true, httpStatus: 304 });
    expect(seen[0]?.['if-modified-since']).toBe('Sat, 17 Oct 2026 10:00:00 GMT');
  });

  it('follows up to three redirects and refuses a fourth', async () => {
    for (const hop of [1, 2, 3, 4]) {
      routes.set(`/hop${hop}`, (res) => res.writeHead(302, { location: `/hop${hop + 1}` }).end());
    }
    routes.set('/hop4', (res) => res.writeHead(200).end(CALENDAR));
    const ok = await client().get(new URL(`${base}/hop1`), NO_VALIDATORS);
    expect(ok.notModified).toBe(false);

    routes.set('/hop4', (res) => res.writeHead(301, { location: '/hop5' }).end());
    routes.set('/hop5', (res) => res.writeHead(200).end(CALENDAR));
    expect((await failure(client().get(new URL(`${base}/hop1`), NO_VALIDATORS))).code).toBe(
      'too_many_redirects',
    );
  });

  it('re-validates redirect targets', async () => {
    routes.set('/to-file', (res) => res.writeHead(302, { location: 'file:///etc/passwd' }).end());
    routes.set('/to-creds', (res) =>
      res.writeHead(307, { location: 'http://user:pw@127.0.0.1/x.ics' }).end(),
    );
    expect((await failure(client().get(new URL(`${base}/to-file`), NO_VALIDATORS))).code).toBe(
      'invalid_url',
    );
    expect((await failure(client().get(new URL(`${base}/to-creds`), NO_VALIDATORS))).code).toBe(
      'invalid_url',
    );
  });

  it.each([
    [401, 'http_unauthorized'],
    [403, 'http_unauthorized'],
    [404, 'http_not_found'],
    [410, 'http_not_found'],
    [429, 'http_rate_limited'],
    [500, 'http_server_error'],
    [503, 'http_server_error'],
    [418, 'http_error'],
  ])('maps HTTP %i to %s without reading the body', async (status, code) => {
    routes.set('/status', (res) => res.writeHead(status).end('<html>secret details</html>'));
    const error = await failure(client().get(new URL(`${base}/status`), NO_VALIDATORS));
    expect(error).toMatchObject({ code, httpStatus: status });
    expect(error.message).not.toContain('secret');
  });

  it('caps the body by Content-Length and while streaming', async () => {
    const small = client({ maxBytes: 1024 });
    routes.set('/declared', (res) =>
      res.writeHead(200, { 'content-length': '4096' }).end('x'.repeat(4096)),
    );
    routes.set('/chunked', (res) => {
      res.writeHead(200);
      for (let i = 0; i < 8; i += 1) res.write('x'.repeat(512));
      res.end();
    });
    expect((await failure(small.get(new URL(`${base}/declared`), NO_VALIDATORS))).code).toBe(
      'too_large',
    );
    expect((await failure(small.get(new URL(`${base}/chunked`), NO_VALIDATORS))).code).toBe(
      'too_large',
    );
  });

  it('decompresses gzip and caps the decompressed size (zip bombs)', async () => {
    routes.set('/gzip', (res) =>
      res.writeHead(200, { 'content-encoding': 'gzip' }).end(gzipSync(CALENDAR)),
    );
    routes.set('/bomb', (res) =>
      res.writeHead(200, { 'content-encoding': 'gzip' }).end(gzipSync(Buffer.alloc(64 * 1024))),
    );
    routes.set('/odd', (res) => res.writeHead(200, { 'content-encoding': 'zstd-ish' }).end('x'));
    const result = await client().get(new URL(`${base}/gzip`), NO_VALIDATORS);
    expect(result.notModified ? null : result.body.toString()).toBe(CALENDAR);
    expect(
      (await failure(client({ maxBytes: 8 * 1024 }).get(new URL(`${base}/bomb`), NO_VALIDATORS)))
        .code,
    ).toBe('too_large');
    expect((await failure(client().get(new URL(`${base}/odd`), NO_VALIDATORS))).code).toBe(
      'http_error',
    );
  });

  it('gives up after the total timeout', async () => {
    routes.set('/slow', (res) => {
      res.writeHead(200);
      res.write('BEGIN:VCALENDAR\r\n');
    });
    const error = await failure(
      client({ totalTimeoutMs: 200 }).get(new URL(`${base}/slow`), NO_VALIDATORS),
    );
    expect(error.code).toBe('timeout');
  });

  it('reports refused connections and unknown hosts', async () => {
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const port = (closed.address() as AddressInfo).port;
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    expect(
      (await failure(client().get(new URL(`http://127.0.0.1:${port}/x.ics`), NO_VALIDATORS))).code,
    ).toBe('connection_failed');
    expect(
      (
        await failure(
          client().get(new URL('http://calendar.stayledger.invalid/x.ics'), NO_VALIDATORS),
        )
      ).code,
    ).toBe('dns_failed');
  });

  it('blocks hosts that resolve to private addresses unless allow-private is set', async () => {
    const strict = client({ allowPrivate: false });
    const error = await failure(strict.get(new URL('https://localhost/x.ics'), NO_VALIDATORS));
    expect(error.code).toBe('blocked_destination');
  });
});
