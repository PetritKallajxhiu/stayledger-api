import {
  type ActivityEvent,
  addDays,
  type ChannelConnection,
  type ExportFeed,
  nightsBetween,
  type OnboardingStatus,
  type Organization,
  type Paginated,
  todayIn,
} from '@stayledger/contracts';
import { Types } from 'mongoose';
import request from 'supertest';
import {
  ExportFeed as ExportFeedModel,
  type ExportFeedRecord,
} from '../src/channels/schemas/export-feed.schema.js';
import type { DomainEvents } from '../src/common/events/domain-events.js';
import { EventBus } from '../src/common/events/event-bus.js';
import { ComplianceEnforcement } from '../src/compliance/compliance-ports.js';
import { Property, type PropertyRecord } from '../src/properties/property.schema.js';
import { Reservation } from '../src/reservations/reservation.schema.js';
import { addMember, createOrganization, signUpVerified } from './support/factories.js';
import {
  IcalTestServer,
  icsCalendar,
  seedProperty,
  waitForFirstSync,
} from './support/ical-server.js';
import { createTestApp, type TestApp, type TestClient } from './support/test-app.js';

const FEED_URL = /^http:\/\/api\.test\/api\/v1\/feeds\/[A-Za-z0-9_-]{43}\.ics$/;

function feedPath(feed: ExportFeed): string {
  return new URL(feed.url!).pathname;
}

function eventsOf(body: string): { uid: string; start: string; summary: string }[] {
  return body
    .split('BEGIN:VEVENT\r\n')
    .slice(1)
    .map((block) => ({
      uid: /UID:(.+)\r\n/.exec(block)?.[1] ?? '',
      start: /DTSTART;VALUE=DATE:(\d{8})/.exec(block)?.[1] ?? '',
      summary: /SUMMARY:(.+)\r\n/.exec(block)?.[1] ?? '',
    }));
}

describe('Export feeds', () => {
  let t: TestApp;
  let feeds: IcalTestServer;
  let owner: TestClient;
  let org: Organization;
  const changes: DomainEvents['reservations.changed'][] = [];

  beforeAll(async () => {
    t = await createTestApp();
    feeds = new IcalTestServer();
    await feeds.start();
    owner = (await signUpVerified(t, { name: 'Olivia Owner' })).client;
    org = await createOrganization(owner, 'Canal Stays');
    t.app.get(EventBus).subscribe('reservations.changed', 'test.capture', (event) => {
      changes.push(event);
    });
  });

  afterAll(async () => {
    await feeds.stop();
    await t.close();
  });

  const today = () => todayIn('Europe/Amsterdam', t.clock.now());
  const day = (offset: number) => addDays(today(), offset);
  const ymd = (offset: number) => day(offset).replaceAll('-', '');
  const fetchFeed = (path: string, etag?: string) => {
    const req = request(t.app.getHttpServer()).get(path);
    return etag ? req.set('If-None-Match', etag) : req;
  };

  async function seedEntry(
    property: PropertyRecord,
    from: number,
    to: number,
    overrides: Partial<Reservation> = {},
  ): Promise<string> {
    const created = await t.connection.model<Reservation>(Reservation.name).create({
      organizationId: property.organizationId,
      propertyId: property._id,
      kind: 'reservation',
      status: 'confirmed',
      source: 'manual',
      channel: 'direct',
      checkIn: day(from),
      checkOut: day(to),
      nights: nightsBetween(day(from), day(to)),
      guestName: 'Anna Privacy',
      notes: 'Door code 1234',
      ...overrides,
    });
    return created._id.toHexString();
  }

  async function connectFeed(property: PropertyRecord, channel: string, body: string) {
    const path = `/${channel}-${property._id.toHexString()}.ics`;
    feeds.serve(path, body);
    const created = await owner.post(`/orgs/${org.id}/connections`, {
      propertyId: property._id.toHexString(),
      channel,
      url: feeds.url(path),
    });
    expect(created.status).toBe(201);
    await waitForFirstSync(t, (created.body as ChannelConnection).id);
  }

  async function createFeed(body: Record<string, unknown>): Promise<ExportFeed> {
    const response = await owner.post(`/orgs/${org.id}/export-feeds`, body);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as ExportFeed;
  }

  /** A property with manual entries and Airbnb and Booking.com imports. */
  async function busyProperty() {
    const property = await seedProperty(t, org.id);
    const direct = await seedEntry(property, 2, 5);
    const ownerStay = await seedEntry(property, 8, 10, {
      kind: 'block',
      channel: null,
      guestName: null,
      blockReason: 'owner_stay',
    });
    await seedEntry(property, 12, 14, { status: 'cancelled', cancellationReason: 'manual' });
    await seedEntry(property, -45, -40);
    const recent = await seedEntry(property, -20, -15);
    // A booking taken on Airbnb but typed in by hand: still Airbnb's own.
    await seedEntry(property, 60, 62, { channel: 'airbnb', guestName: null });
    await connectFeed(
      property,
      'airbnb',
      icsCalendar(today(), [
        { uid: 'a-res@airbnb.com', from: 15, to: 18 },
        { uid: 'a-block@airbnb.com', from: 20, to: 22, summary: 'Airbnb (Not available)' },
      ]),
    );
    await connectFeed(
      property,
      'booking_com',
      icsCalendar(today(), [
        { uid: 'b-res@booking.com', from: 25, to: 28, summary: 'CLOSED - Not available' },
      ]),
    );
    return { property, direct, ownerStay, recent };
  }

  it('publishes availability for a destination without guest data or its own bookings', async () => {
    const { property, direct, ownerStay, recent } = await busyProperty();
    changes.length = 0;
    const feed = await createFeed({
      propertyId: property._id.toHexString(),
      destination: 'airbnb',
    });
    expect(feed).toMatchObject({
      propertyId: property._id.toHexString(),
      destination: 'airbnb',
      includeBlocks: true,
      lastAccessedAt: null,
      accessCount: 0,
    });
    expect(feed.url).toMatch(FEED_URL);
    expect(changes).toEqual([
      { organizationId: org.id, propertyIds: [property._id.toHexString()], cause: 'manual' },
    ]);

    const response = await fetchFeed(feedPath(feed));
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('text/calendar; charset=utf-8');
    expect(response.headers['cache-control']).toBe('private, max-age=300');
    expect(response.headers['etag']).toMatch(/^"[A-Za-z0-9_-]+"$/);
    const body = response.text;
    expect(body.startsWith('BEGIN:VCALENDAR\r\nPRODID:-//Stayledger//Hub Calendar//EN\r\n')).toBe(
      true,
    );
    expect(body).toContain('X-WR-CALNAME:Canal House Loft (Stayledger)\r\n');
    expect(body).not.toMatch(/Anna|Door code|airbnb\.com|booking\.com/);

    const events = eventsOf(body);
    expect(events.map((event) => [event.start, event.summary])).toEqual([
      [ymd(-20), 'Reserved'],
      [ymd(2), 'Reserved'],
      [ymd(8), 'Not available'],
      [ymd(25), 'Reserved'],
    ]);
    expect(events.map((event) => event.uid)).toEqual(
      expect.arrayContaining([
        `${recent}@stayledger.app`,
        `${direct}@stayledger.app`,
        `${ownerStay}@stayledger.app`,
      ]),
    );

    const notModified = await fetchFeed(feedPath(feed), response.headers['etag']);
    expect(notModified.status).toBe(304);
    expect(notModified.text).toBe('');

    const listed = async () =>
      (
        (await owner.get(`/orgs/${org.id}/export-feeds?propertyId=${property._id.toHexString()}`))
          .body as ExportFeed[]
      )[0]!;
    expect(await listed()).toMatchObject({ accessCount: 1, lastAccessedAt: expect.any(String) });
    t.clock.advance(61_000);
    await fetchFeed(feedPath(feed));
    expect((await listed()).accessCount).toBe(2);
  });

  it('honours includeBlocks and excludes each destination’s own imports', async () => {
    const { property } = await busyProperty();
    const booking = await createFeed({
      propertyId: property._id.toHexString(),
      destination: 'booking_com',
      includeBlocks: false,
    });
    const starts = async (feed: ExportFeed) =>
      eventsOf((await fetchFeed(feedPath(feed))).text).map((event) => event.start);
    expect(await starts(booking)).toEqual([ymd(-20), ymd(2), ymd(15), ymd(60)]);

    const patched = await owner.patch(`/orgs/${org.id}/export-feeds/${booking.id}`, {
      includeBlocks: true,
    });
    expect(patched.status).toBe(200);
    expect(patched.body.includeBlocks).toBe(true);
    expect(await starts(booking)).toEqual([ymd(-20), ymd(2), ymd(8), ymd(15), ymd(20), ymd(60)]);

    const any = await createFeed({ propertyId: property._id.toHexString(), destination: 'any' });
    expect(await starts(any)).toEqual([
      ymd(-20),
      ymd(2),
      ymd(8),
      ymd(15),
      ymd(20),
      ymd(25),
      ymd(60),
    ]);
  });

  it('enforces one feed per destination, regenerates links and deletes feeds', async () => {
    const property = await seedProperty(t, org.id);
    const feed = await createFeed({ propertyId: property._id.toHexString(), destination: 'vrbo' });
    const duplicate = await owner.post(`/orgs/${org.id}/export-feeds`, {
      propertyId: property._id.toHexString(),
      destination: 'vrbo',
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.detail).toBe('Canal House Loft already has an export calendar for Vrbo.');
    for (const body of [
      { propertyId: property._id.toHexString(), destination: 'myspace' },
      { propertyId: 'nope', destination: 'vrbo' },
      { propertyId: property._id.toHexString(), destination: 'agoda', includeBlocks: 'yes' },
      { propertyId: property._id.toHexString(), destination: 'agoda', token: 'mine' },
    ]) {
      expect((await owner.post(`/orgs/${org.id}/export-feeds`, body)).status).toBe(422);
    }
    expect(
      (
        await owner.post(`/orgs/${org.id}/export-feeds`, {
          propertyId: new Types.ObjectId().toHexString(),
          destination: 'vrbo',
        })
      ).status,
    ).toBe(404);

    const regenerated = await owner.post(`/orgs/${org.id}/export-feeds/${feed.id}/regenerate`);
    expect(regenerated.status).toBe(200);
    const fresh = regenerated.body as ExportFeed;
    expect(fresh.url).toMatch(FEED_URL);
    expect(fresh.url).not.toBe(feed.url);
    expect((await fetchFeed(feedPath(feed))).status).toBe(404);
    expect((await fetchFeed(feedPath(fresh))).status).toBe(200);

    changes.length = 0;
    expect((await owner.delete(`/orgs/${org.id}/export-feeds/${feed.id}`)).status).toBe(204);
    expect((await fetchFeed(feedPath(fresh))).status).toBe(404);
    expect(changes).toEqual([
      { organizationId: org.id, propertyIds: [property._id.toHexString()], cause: 'manual' },
    ]);
    expect((await owner.delete(`/orgs/${org.id}/export-feeds/${feed.id}`)).status).toBe(404);

    const activity = await owner.get(
      `/orgs/${org.id}/activity?propertyId=${property._id.toHexString()}`,
    );
    expect((activity.body as Paginated<ActivityEvent>).items.map((event) => event.type)).toEqual([
      'export_feed.deleted',
      'export_feed.regenerated',
      'export_feed.created',
    ]);
  });

  it('retires deleted feeds for a grace period instead of removing them', async () => {
    // A workspace of its own, so the onboarding checklist only sees this feed.
    const member = (await signUpVerified(t, { name: 'Rita Retire' })).client;
    const own = await createOrganization(member, 'Retired Feeds');
    const property = await seedProperty(t, own.id);
    const propertyId = property._id.toHexString();
    const base = `/orgs/${own.id}/export-feeds`;
    const exportStep = async () =>
      ((await member.get(`/orgs/${own.id}/onboarding`)).body as OnboardingStatus).steps.find(
        (step) => step.key === 'export',
      )?.done;

    const created = await member.post(base, { propertyId, destination: 'booking_com' });
    expect(created.status).toBe(201);
    const feed = created.body as ExportFeed;
    expect(await exportStep()).toBe(true);

    changes.length = 0;
    expect((await member.delete(`${base}/${feed.id}`)).status).toBe(204);
    expect(changes).toEqual([
      { organizationId: own.id, propertyIds: [propertyId], cause: 'manual' },
    ]);

    // Gone for members and platforms alike.
    expect((await member.get(base)).body).toEqual([]);
    expect((await member.patch(`${base}/${feed.id}`, { includeBlocks: false })).status).toBe(404);
    expect((await member.post(`${base}/${feed.id}/regenerate`)).status).toBe(404);
    expect((await member.delete(`${base}/${feed.id}`)).status).toBe(404);
    expect((await fetchFeed(feedPath(feed))).status).toBe(404);
    expect(await exportStep()).toBe(false);

    // Kept, retired, until the TTL index removes it 72 hours later (a day after the 48-hour grace period).
    const feeds = t.connection.model<ExportFeedModel>(ExportFeedModel.name);
    const stored = await feeds.findById(feed.id).lean<ExportFeedRecord>();
    expect(stored?.retiredAt).toBeInstanceOf(Date);
    const indexes = await feeds.collection.indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: { retiredAt: 1 }, expireAfterSeconds: 72 * 60 * 60 }),
        expect.objectContaining({
          key: { organizationId: 1, propertyId: 1, destination: 1 },
          unique: true,
          partialFilterExpression: { retiredAt: null },
        }),
      ]),
    );

    // The destination can get a new feed right away, and still only one active one.
    const again = await member.post(base, { propertyId, destination: 'booking_com' });
    expect(again.status).toBe(201);
    expect((again.body as ExportFeed).id).not.toBe(feed.id);
    expect((again.body as ExportFeed).url).not.toBe(feed.url);
    expect((await member.post(base, { propertyId, destination: 'booking_com' })).status).toBe(409);
    expect(((await member.get(base)).body as ExportFeed[]).map((f) => f.id)).toEqual([
      (again.body as ExportFeed).id,
    ]);
    expect(await feeds.countDocuments({ propertyId: property._id })).toBe(2);
  });

  it('answers 404 for unknown tokens, malformed names and archived properties', async () => {
    const property = await seedProperty(t, org.id);
    const feed = await createFeed({
      propertyId: property._id.toHexString(),
      destination: 'airbnb',
    });
    const token = feedPath(feed).split('/').pop()!.replace('.ics', '');

    expect((await fetchFeed(`/api/v1/feeds/${token}`)).status).toBe(404);
    expect((await fetchFeed(`/api/v1/feeds/${token}.ical`)).status).toBe(404);
    expect((await fetchFeed(`/api/v1/feeds/${'A'.repeat(43)}.ics`)).status).toBe(404);
    expect((await fetchFeed('/api/v1/feeds/..%2F..%2Fetc.ics')).status).toBe(404);

    await t.connection
      .model<Property>(Property.name)
      .updateOne({ _id: property._id }, { $set: { status: 'archived' } });
    const archived = await fetchFeed(feedPath(feed));
    expect(archived.status).toBe(404);
    expect(archived.body.instance).toBe('/api/v1/feeds/[redacted]');
    expect(
      (
        await owner.post(`/orgs/${org.id}/export-feeds`, {
          propertyId: property._id.toHexString(),
          destination: 'vrbo',
        })
      ).status,
    ).toBe(409);
  });

  it('hides other tenants’ feeds and enforces roles', async () => {
    const property = await seedProperty(t, org.id);
    const feed = await createFeed({
      propertyId: property._id.toHexString(),
      destination: 'holidu',
    });
    const bob = (await signUpVerified(t, { name: 'Bob' })).client;
    const bobOrg = await createOrganization(bob, 'Bob Lets');

    for (const base of [`/orgs/${org.id}/export-feeds`, `/orgs/${bobOrg.id}/export-feeds`]) {
      const own = base.includes(bobOrg.id);
      if (!own) expect((await bob.get(base)).status).toBe(404);
      expect((await bob.patch(`${base}/${feed.id}`, { includeBlocks: false })).status).toBe(404);
      expect((await bob.post(`${base}/${feed.id}/regenerate`)).status).toBe(404);
      expect((await bob.delete(`${base}/${feed.id}`)).status).toBe(404);
      expect(
        (await bob.post(base, { propertyId: property._id.toHexString(), destination: 'agoda' }))
          .status,
      ).toBe(404);
    }
    expect((await bob.get(`/orgs/${bobOrg.id}/export-feeds`)).body).toEqual([]);

    const viewer = (await addMember(t, owner, org.id, 'viewer')).client;
    const base = `/orgs/${org.id}/export-feeds`;
    const seenByViewer = await viewer.get(base);
    expect(seenByViewer.status).toBe(200);
    // The URL is a bearer secret: viewers see the feed but not its link.
    const viewerFeed = (seenByViewer.body as ExportFeed[]).find((f) => f.id === feed.id);
    expect(viewerFeed).toMatchObject({ id: feed.id, url: null });
    const ownerFeed = ((await owner.get(base)).body as ExportFeed[]).find((f) => f.id === feed.id);
    expect(ownerFeed?.url).toMatch(/\.ics$/);
    expect(
      (await viewer.post(base, { propertyId: property._id.toHexString(), destination: 'agoda' }))
        .status,
    ).toBe(403);
    expect((await viewer.patch(`${base}/${feed.id}`, { includeBlocks: false })).status).toBe(403);
    expect((await viewer.post(`${base}/${feed.id}/regenerate`)).status).toBe(403);
    expect((await viewer.delete(`${base}/${feed.id}`)).status).toBe(403);
    expect((await fetchFeed(feedPath(feed))).status).toBe(200);
  });
});

describe('Export feeds with night-cap enforcement', () => {
  let t: TestApp;
  let owner: TestClient;
  let org: Organization;
  const block = { start: '', end: '' };

  beforeAll(async () => {
    t = await createTestApp((builder) =>
      builder.overrideProvider(ComplianceEnforcement).useValue({
        enforcementBlock: () => Promise.resolve(block.start ? { ...block } : null),
      } satisfies ComplianceEnforcement),
    );
    owner = (await signUpVerified(t)).client;
    org = await createOrganization(owner);
  });

  afterAll(async () => {
    await t.close();
  });

  it('closes the rest of the capped period on every destination', async () => {
    const property = await seedProperty(t, org.id, {
      name: 'Shoreditch Studio',
      timezone: 'Europe/London',
    });
    const response = await owner.post(`/orgs/${org.id}/export-feeds`, {
      propertyId: property._id.toHexString(),
      destination: 'booking_com',
      includeBlocks: false,
    });
    const feed = response.body as ExportFeed;
    const download = () => request(t.app.getHttpServer()).get(new URL(feed.url!).pathname);

    const before = await download();
    expect(eventsOf(before.text)).toEqual([]);

    Object.assign(block, { start: '2026-12-20', end: '2027-01-01' });
    const after = await download();
    expect(after.headers['etag']).not.toBe(before.headers['etag']);
    expect(eventsOf(after.text)).toEqual([
      {
        uid: `limit-${property._id.toHexString()}-2026@stayledger.app`,
        start: '20261220',
        summary: 'Not available',
      },
    ]);
    expect(after.text).toContain('DTEND;VALUE=DATE:20270101\r\n');
  });
});
