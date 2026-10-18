import {
  type ActivityEvent,
  addDays,
  type Alert,
  type ChannelConnection,
  type Organization,
  type Paginated,
  type TestFeedResult,
  todayIn,
} from '@stayledger/contracts';
import { Types } from 'mongoose';
import { ConnectionsService } from '../src/channels/connections/connections.service.js';
import {
  ChannelConnection as ConnectionModel,
  type ChannelConnectionRecord,
} from '../src/channels/schemas/connection.schema.js';
import { SyncService } from '../src/channels/sync/sync.service.js';
import { EventBus } from '../src/common/events/event-bus.js';
import type { DomainEvents } from '../src/common/events/domain-events.js';
import { Reservation, type ReservationRecord } from '../src/reservations/reservation.schema.js';
import { addMember, createOrganization, signUpVerified } from './support/factories.js';
import {
  type FeedEvent,
  IcalTestServer,
  icsCalendar,
  seedProperty,
  waitForFirstSync,
} from './support/ical-server.js';
import { createTestApp, type TestApp, type TestClient } from './support/test-app.js';

const STAYS: FeedEvent[] = [
  { uid: 'past@airbnb.com', from: -6, to: -2 },
  { uid: 'soon@airbnb.com', from: 3, to: 6 },
  { uid: 'later@airbnb.com', from: 12, to: 16 },
  { uid: 'block@airbnb.com', from: 20, to: 22, summary: 'Airbnb (Not available)' },
];

describe('Calendar connections', () => {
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
  const todayPlus = (days: number) => addDays(today(), days);
  const connectionRecord = (id: string) =>
    t.connection
      .model<ConnectionModel>(ConnectionModel.name)
      .findById(id)
      .lean<ChannelConnectionRecord>();
  const entries = (propertyId: Types.ObjectId) =>
    t.connection
      .model<Reservation>(Reservation.name)
      .find({ propertyId })
      .sort({ checkIn: 1 })
      .lean<ReservationRecord[]>();

  async function createConnection(
    client: TestClient,
    organization: Organization,
    body: Record<string, unknown>,
  ): Promise<ChannelConnection> {
    const response = await client.post(`/orgs/${organization.id}/connections`, body);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as ChannelConnection;
  }

  it('connects a calendar without ever exposing or storing the link in clear text', async () => {
    feeds.serve('/calendar/ical/41825.ics', icsCalendar(today(), STAYS));
    const property = await seedProperty(t, org.id);
    const url = `${feeds.url('/calendar/ical/41825.ics')}?s=5ecr3t-t0ken`;

    const connection = await createConnection(owner, org, {
      propertyId: property._id.toHexString(),
      channel: 'airbnb',
      url: `  ${url}  `,
      label: '  Main listing ',
    });
    expect(connection).toMatchObject({
      propertyId: property._id.toHexString(),
      channel: 'airbnb',
      label: 'Main listing',
      health: 'pending',
      paused: false,
      isDemo: false,
      lastSyncAt: null,
      consecutiveFailures: 0,
    });
    expect(connection.urlHint).toMatch(/^127\.0\.0\.1:\d+\/…\/25\.ics$/);
    expect(JSON.stringify(connection)).not.toContain('5ecr3t');

    await waitForFirstSync(t, connection.id);
    const record = await connectionRecord(connection.id);
    expect(record?.urlEncrypted).not.toContain('5ecr3t');
    expect(record?.urlEncrypted).toMatch(/^v1\./);

    const listed = await owner.get(
      `/orgs/${org.id}/connections?propertyId=${property._id.toHexString()}`,
    );
    expect((listed.body as ChannelConnection[]).map((c) => [c.id, c.health])).toEqual([
      [connection.id, 'healthy'],
    ]);
    expect(JSON.stringify(listed.body)).not.toContain('5ecr3t');
    expect((await entries(property._id)).map((e) => e.externalUid)).toHaveLength(4);
    expect(changes).toContainEqual({
      organizationId: org.id,
      propertyIds: [property._id.toHexString()],
      cause: 'sync',
    });

    const activity = await owner.get(`/orgs/${org.id}/activity`);
    expect((activity.body as Paginated<ActivityEvent>).items.map((e) => e.summary)).toContain(
      'Airbnb calendar connected to Canal House Loft',
    );

    const duplicate = await owner.post(`/orgs/${org.id}/connections`, {
      propertyId: property._id.toHexString(),
      channel: 'airbnb',
      url,
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.detail).toBe('This calendar is already connected to this property.');
  });

  it('validates links and properties', async () => {
    const property = await seedProperty(t, org.id);
    const archived = await seedProperty(t, org.id, { status: 'archived' });
    const post = (body: Record<string, unknown>) => owner.post(`/orgs/${org.id}/connections`, body);
    const valid = { propertyId: property._id.toHexString(), channel: 'airbnb' };

    const ftp = await post({ ...valid, url: 'ftp://calendar.example.com/x.ics' });
    expect(ftp.status).toBe(422);
    expect(ftp.body.errors).toEqual([
      { field: 'url', message: 'Calendar links must start with https://.' },
    ]);
    expect((await post({ ...valid, url: 'demo://canal/airbnb' })).status).toBe(422);
    expect((await post({ ...valid, url: 'https://user:pw@example.com/x.ics' })).status).toBe(422);
    expect((await post({ ...valid, url: `https://example.com/${'a'.repeat(2050)}` })).status).toBe(
      422,
    );
    expect((await post({ ...valid, channel: 'myspace', url: feeds.url('/x.ics') })).status).toBe(
      422,
    );
    expect((await post({ ...valid, url: feeds.url('/x.ics'), extra: true })).status).toBe(422);
    expect(
      (
        await post({
          ...valid,
          propertyId: new Types.ObjectId().toHexString(),
          url: feeds.url('/x.ics'),
        })
      ).status,
    ).toBe(404);
    expect(
      (await post({ ...valid, propertyId: archived._id.toHexString(), url: feeds.url('/x.ics') }))
        .status,
    ).toBe(409);
  });

  it('tests a link without saving anything', async () => {
    feeds.serve('/test.ics', icsCalendar(today(), STAYS));
    feeds.serve('/page.html', '<!doctype html><html><body>Listing</body></html>');
    const before = await t.connection.model(ConnectionModel.name).countDocuments();
    const test = (url: string, channel = 'airbnb') =>
      owner.post(`/orgs/${org.id}/connections/test`, { url, channel });

    const ok = await test(feeds.url('/test.ics'));
    expect(ok.status).toBe(200);
    expect(ok.body as TestFeedResult).toEqual({
      ok: true,
      eventCount: 4,
      reservations: 3,
      blocks: 1,
      range: { from: todayPlus(-6), to: todayPlus(22) },
      error: null,
    });

    const missing = await test(feeds.url('/nope.ics'));
    expect(missing.status).toBe(200);
    expect(missing.body).toMatchObject({
      ok: false,
      eventCount: 0,
      range: null,
      error: { code: 'http_not_found', httpStatus: 404 },
    });
    expect((await test(feeds.url('/page.html'))).body.error.code).toBe('invalid_calendar');
    expect((await test('http://user:pw@127.0.0.1/x.ics')).body.error.code).toBe('invalid_url');
    expect((await test(feeds.url('/test.ics'), 'nope')).status).toBe(422);
    expect(await t.connection.model(ConnectionModel.name).countDocuments()).toBe(before);
  });

  it('renames, pauses, resumes and replaces the link', async () => {
    feeds.serve('/a.ics', icsCalendar(today(), STAYS));
    feeds.serve('/b.ics', icsCalendar(today(), STAYS));
    const property = await seedProperty(t, org.id);
    const first = await createConnection(owner, org, {
      propertyId: property._id.toHexString(),
      channel: 'vrbo',
      url: feeds.url('/a.ics'),
    });
    const second = await createConnection(owner, org, {
      propertyId: property._id.toHexString(),
      channel: 'booking_com',
      url: feeds.url('/b.ics'),
    });
    await waitForFirstSync(t, first.id);
    await waitForFirstSync(t, second.id);
    const patch = (body: Record<string, unknown>) =>
      owner.patch(`/orgs/${org.id}/connections/${first.id}`, body);

    expect((await patch({ label: 'Vrbo main' })).body.label).toBe('Vrbo main');
    expect((await patch({ label: '   ' })).body.label).toBeNull();

    const paused = await patch({ paused: true });
    expect(paused.body).toMatchObject({ paused: true, health: 'paused', nextSyncAt: null });
    const resumed = await patch({ paused: false });
    expect(resumed.body).toMatchObject({ paused: false, health: 'healthy' });

    const replaced = await patch({ url: feeds.url('/replacement-feed.ics') });
    expect(replaced.status).toBe(200);
    expect(replaced.body).toMatchObject({ health: 'pending', lastError: null });
    expect(replaced.body.urlHint).toMatch(/…\/ed\.ics$/);
    const record = await connectionRecord(first.id);
    expect(record).toMatchObject({ etag: null, lastModified: null, contentHash: null });
    expect(record!.nextSyncAt.getTime()).toBeLessThanOrEqual(t.clock.now().getTime());

    expect((await patch({ url: 'http://user:pw@127.0.0.1/x' })).status).toBe(422);
    const clash = await patch({ url: feeds.url('/b.ics') });
    expect(clash.status).toBe(409);
    expect((await patch({ paused: 'yes' })).status).toBe(422);

    const activity = await owner.get(
      `/orgs/${org.id}/activity?propertyId=${property._id.toHexString()}`,
    );
    expect((activity.body as Paginated<ActivityEvent>).items.map((e) => e.summary)).toEqual(
      expect.arrayContaining([
        'Vrbo calendar for Canal House Loft renamed',
        'Vrbo calendar for Canal House Loft paused',
        'Vrbo calendar for Canal House Loft link replaced',
      ]),
    );
  });

  it('deletes a connection with its upcoming entries and alerts, keeping past stays', async () => {
    feeds.serve('/delete-me.ics', icsCalendar(today(), STAYS));
    const property = await seedProperty(t, org.id);
    const connection = await createConnection(owner, org, {
      propertyId: property._id.toHexString(),
      channel: 'airbnb',
      url: feeds.url('/delete-me.ics'),
    });
    await waitForFirstSync(t, connection.id);
    feeds.fail('/delete-me.ics', 403);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      t.clock.advance(61_000);
      expect((await owner.post(`/orgs/${org.id}/connections/${connection.id}/sync`)).status).toBe(
        200,
      );
    }
    const alertsBefore = await owner.get(`/orgs/${org.id}/alerts?status=open`);
    expect((alertsBefore.body as Paginated<Alert>).items.map((a) => a.connectionId)).toContain(
      connection.id,
    );
    changes.length = 0;

    const removed = await owner.delete(`/orgs/${org.id}/connections/${connection.id}`);
    expect(removed.status).toBe(204);
    expect((await owner.get(`/orgs/${org.id}/connections/${connection.id}`)).status).toBe(404);

    const remaining = await entries(property._id);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]).toMatchObject({
      checkIn: todayPlus(-6),
      connectionId: null,
      externalUid: null,
      status: 'confirmed',
      source: 'ical',
    });
    const alertsAfter = await owner.get(`/orgs/${org.id}/alerts?status=open`);
    expect((alertsAfter.body as Paginated<Alert>).items.map((a) => a.connectionId)).not.toContain(
      connection.id,
    );
    expect(changes).toEqual([
      {
        organizationId: org.id,
        propertyIds: [property._id.toHexString()],
        cause: 'connection_removed',
      },
    ]);
    expect((await owner.delete(`/orgs/${org.id}/connections/${connection.id}`)).status).toBe(404);
  });

  it('imports generated demo feeds without network access', async () => {
    const property = await seedProperty(t, org.id, { isDemo: true });
    const connections = t.app.get(ConnectionsService);
    const sync = t.app.get(SyncService);
    const requestsBefore = feeds.requests.length;

    const demo = await connections.createDemoConnection(
      org.id,
      property._id,
      'airbnb',
      'demo://canal/airbnb',
    );
    expect(demo).toMatchObject({ isDemo: true, urlHint: 'demo://canal/airbnb', health: 'pending' });
    expect(
      (
        await connections.createDemoConnection(
          org.id,
          property._id,
          'airbnb',
          'demo://canal/airbnb',
        )
      ).id,
    ).toBe(demo.id);

    const run = await sync.syncConnection(demo.id, 'initial');
    expect(run).toMatchObject({ status: 'success', httpStatus: null });
    expect(run.stats).toMatchObject({ events: 5, added: 5 });
    const imported = await entries(property._id);
    expect(imported.every((e) => e.source === 'demo' && e.isDemo)).toBe(true);
    expect(imported.filter((e) => e.kind === 'block')).toHaveLength(1);

    const holidu = await connections.createDemoConnection(
      org.id,
      property._id,
      'holidu',
      'demo://lisbon/holidu',
    );
    const failed = await sync.syncConnection(holidu.id, 'initial');
    expect(failed).toMatchObject({
      status: 'failed',
      error: { code: 'http_not_found', httpStatus: 404 },
    });
    expect(feeds.requests.length).toBe(requestsBefore);

    await expect(
      connections.createDemoConnection(org.id, property._id, 'vrbo', 'demo://canal/airbnb'),
    ).rejects.toThrow('Unknown demo feed');
    expect(
      (await owner.patch(`/orgs/${org.id}/connections/${demo.id}`, { url: feeds.url('/x.ics') }))
        .status,
    ).toBe(409);
  });

  it('hides other tenants’ connections and enforces roles', async () => {
    feeds.serve('/tenant.ics', icsCalendar(today(), STAYS));
    const property = await seedProperty(t, org.id);
    const connection = await createConnection(owner, org, {
      propertyId: property._id.toHexString(),
      channel: 'airbnb',
      url: feeds.url('/tenant.ics'),
    });
    await waitForFirstSync(t, connection.id);

    const bob = (await signUpVerified(t, { name: 'Bob' })).client;
    const bobOrg = await createOrganization(bob, 'Bob Lets');
    const base = `/orgs/${org.id}/connections`;
    const own = `/orgs/${bobOrg.id}/connections`;

    for (const response of [
      await bob.get(base),
      await bob.get(`${base}/${connection.id}`),
      await bob.patch(`${base}/${connection.id}`, { label: 'Mine' }),
      await bob.delete(`${base}/${connection.id}`),
      await bob.post(`${base}/${connection.id}/sync`),
      await bob.post(`${base}/test`, { url: feeds.url('/tenant.ics'), channel: 'airbnb' }),
      await bob.post(base, {
        propertyId: property._id.toHexString(),
        channel: 'airbnb',
        url: feeds.url('/b.ics'),
      }),
      await bob.get(`/orgs/${org.id}/sync-runs`),
      // Bob's own workspace with Alice's ids.
      await bob.get(`${own}/${connection.id}`),
      await bob.patch(`${own}/${connection.id}`, { label: 'Mine' }),
      await bob.delete(`${own}/${connection.id}`),
      await bob.post(`${own}/${connection.id}/sync`),
      await bob.post(own, {
        propertyId: property._id.toHexString(),
        channel: 'airbnb',
        url: feeds.url('/c.ics'),
      }),
      await bob.get(`${own}/not-an-id`),
    ]) {
      expect(response.status).toBe(404);
    }
    expect((await bob.get(own)).body).toEqual([]);
    const bobRuns = await bob.get(`/orgs/${bobOrg.id}/sync-runs?connectionId=${connection.id}`);
    expect(bobRuns.body).toMatchObject({ items: [], total: 0 });
    expect((await owner.get(`${base}/${connection.id}`)).body.label).toBeNull();

    const viewer = (await addMember(t, owner, org.id, 'viewer')).client;
    expect((await viewer.get(base)).status).toBe(200);
    expect((await viewer.get(`${base}/${connection.id}`)).status).toBe(200);
    expect((await viewer.get(`/orgs/${org.id}/sync-runs`)).status).toBe(200);
    for (const response of [
      await viewer.post(base, {
        propertyId: property._id.toHexString(),
        channel: 'airbnb',
        url: feeds.url('/v.ics'),
      }),
      await viewer.post(`${base}/test`, { url: feeds.url('/tenant.ics'), channel: 'airbnb' }),
      await viewer.patch(`${base}/${connection.id}`, { paused: true }),
      await viewer.post(`${base}/${connection.id}/sync`),
      await viewer.delete(`${base}/${connection.id}`),
    ]) {
      expect(response.status).toBe(403);
    }

    const manager = (await addMember(t, owner, org.id, 'manager')).client;
    t.clock.advance(61_000);
    expect((await manager.post(`${base}/${connection.id}/sync`)).status).toBe(200);
  });
});
