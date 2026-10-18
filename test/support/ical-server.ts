import { addDays, type IsoDate } from '@stayledger/contracts';
import { createHash } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Types } from 'mongoose';
import {
  ChannelConnection,
  type ChannelConnectionRecord,
} from '../../src/channels/schemas/connection.schema.js';
import { Property, type PropertyRecord } from '../../src/properties/property.schema.js';
import type { TestApp } from './test-app.js';

export interface FeedEvent {
  uid: string;
  /** Offsets in days from `today`, checkout exclusive. */
  from: number;
  to: number;
  summary?: string;
  description?: string;
  status?: 'CANCELLED' | 'TENTATIVE' | 'CONFIRMED';
}

/** An all-day iCalendar body, dated relative to `today`. */
export function icsCalendar(today: IsoDate, events: FeedEvent[]): string {
  const date = (offset: number) => addDays(today, offset).replaceAll('-', '');
  const lines = [
    'BEGIN:VCALENDAR',
    'PRODID:-//Airbnb Inc//Hosting Calendar 0.8.8//EN',
    'CALSCALE:GREGORIAN',
    'VERSION:2.0',
    ...events.flatMap((event) => [
      'BEGIN:VEVENT',
      `DTSTART;VALUE=DATE:${date(event.from)}`,
      `DTEND;VALUE=DATE:${date(event.to)}`,
      `UID:${event.uid}`,
      ...(event.description ? [`DESCRIPTION:${event.description}`] : []),
      `SUMMARY:${event.summary ?? 'Reserved'}`,
      ...(event.status ? [`STATUS:${event.status}`] : []),
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ];
  return `${lines.join('\r\n')}\r\n`;
}

interface Route {
  status: number;
  body: string;
  etag: boolean;
}

/**
 * Local calendar host for end-to-end tests (the API runs with
 * FEED_FETCH_ALLOW_PRIVATE=true). Feeds are mutable between syncs, can carry
 * ETags, and every request is recorded.
 */
export class IcalTestServer {
  private readonly routes = new Map<string, Route>();
  readonly requests: { path: string; headers: IncomingHttpHeaders }[] = [];
  private server: Server | null = null;
  private port = 0;

  async start(): Promise<void> {
    this.server = createServer((req, res) => {
      // Routes ignore the query string, where platforms put the feed secret.
      const path = new URL(req.url ?? '/', 'http://localhost').pathname;
      this.requests.push({ path, headers: req.headers });
      const route = this.routes.get(path);
      if (!route) {
        res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
        return;
      }
      if (route.status !== 200) {
        res.writeHead(route.status, { 'content-type': 'text/html' }).end(route.body);
        return;
      }
      const etag = `"${createHash('sha1').update(route.body).digest('hex')}"`;
      if (route.etag && req.headers['if-none-match'] === etag) {
        res.writeHead(304, { etag }).end();
        return;
      }
      res
        .writeHead(200, {
          'content-type': 'text/calendar; charset=utf-8',
          ...(route.etag ? { etag } : {}),
        })
        .end(route.body);
    });
    await new Promise<void>((resolve) => this.server?.listen(0, '127.0.0.1', resolve));
    this.port = (this.server.address() as AddressInfo).port;
  }

  async stop(): Promise<void> {
    const server = this.server;
    if (!server) return;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  url(path: string): string {
    return `http://127.0.0.1:${this.port}${path}`;
  }

  /** Serves a calendar body at `path`; with `etag`, conditional requests get 304. */
  serve(path: string, body: string, options: { etag?: boolean } = {}): void {
    this.routes.set(path, { status: 200, body, etag: options.etag ?? false });
  }

  /** Answers `path` with an error status. */
  fail(path: string, status: number): void {
    this.routes.set(path, {
      status,
      body: '<html><body>Internal details</body></html>',
      etag: false,
    });
  }

  requestsTo(path: string): { path: string; headers: IncomingHttpHeaders }[] {
    return this.requests.filter((request) => request.path === path);
  }
}

/** Inserts an active property directly, so calendar tests do not depend on the properties API. */
export async function seedProperty(
  t: TestApp,
  organizationId: string,
  overrides: Partial<Property> = {},
): Promise<PropertyRecord> {
  const created = await t.connection.model<Property>(Property.name).create({
    organizationId: new Types.ObjectId(organizationId),
    name: 'Canal House Loft',
    nickname: null,
    address: { line1: null, city: 'Amsterdam', region: null, postalCode: null, country: 'NL' },
    timezone: 'Europe/Amsterdam',
    unitType: 'entire_home',
    bedrooms: 2,
    maxGuests: 4,
    color: '#0F766E',
    status: 'active',
    archivedAt: null,
    isDemo: false,
    ...overrides,
  });
  return created.toObject<PropertyRecord>();
}

/** Waits until the background initial sync that follows creating a connection has finished. */
export async function waitForFirstSync(t: TestApp, connectionId: string): Promise<void> {
  const connections = t.connection.model<ChannelConnection>(ChannelConnection.name);
  const deadline = Date.now() + 10_000;
  for (;;) {
    const record = await connections.findById(connectionId).lean<ChannelConnectionRecord>();
    if (record?.lastSyncAt && !record.leaseOwner) return;
    if (Date.now() > deadline) throw new Error('The initial sync did not finish');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
