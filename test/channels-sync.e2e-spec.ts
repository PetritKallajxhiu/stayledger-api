import {
  type ActivityEvent,
  type Alert,
  type ChannelConnection,
  type Organization,
  type Paginated,
  SYNC_ERROR_HELP,
  type SyncRun,
  todayIn,
} from '@stayledger/contracts';
import { Types } from 'mongoose';
import { ChannelConnection as ConnectionModel } from '../src/channels/schemas/connection.schema.js';
import { SyncScheduler } from '../src/channels/sync/sync-scheduler.js';
import { EventBus } from '../src/common/events/event-bus.js';
import type { PropertyRecord } from '../src/properties/property.schema.js';
import { Reservation, type ReservationRecord } from '../src/reservations/reservation.schema.js';
import { createOrganization, signUpVerified } from './support/factories.js';
import {
  type FeedEvent,
  IcalTestServer,
  icsCalendar,
  seedProperty,
  waitForFirstSync,
} from './support/ical-server.js';
import { createTestApp, type TestApp, type TestClient } from './support/test-app.js';

const MANUAL_COOLDOWN_MS = 61_000;

describe('Calendar sync engine', () => {
  let t: TestApp;
  let feeds: IcalTestServer;
  let owner: TestClient;
  let org: Organization;
  let feedCounter = 0;

  beforeAll(async () => {
    t = await createTestApp();
    feeds = new IcalTestServer();
    await feeds.start();
    const signedIn = await signUpVerified(t, { name: 'Olivia Owner' });
    owner = signedIn.client;
    org = await createOrganization(owner, 'Canal Stays');
  });

  afterAll(async () => {
    await feeds.stop();
    await t.close();
  });

  const today = () => todayIn('Europe/Amsterdam', t.clock.now());
  const entries = (connectionId: string) =>
    t.connection
      .model<Reservation>(Reservation.name)
      .find({ connectionId: new Types.ObjectId(connectionId) })
      .sort({ checkIn: 1 })
      .lean<ReservationRecord[]>();
  const byUid = async (connectionId: string) =>
    new Map((await entries(connectionId)).map((entry) => [entry.externalUid, entry]));

  /** Creates a property and an Airbnb connection serving `events`, and waits for the first sync. */
  async function connect(events: FeedEvent[], options: { etag?: boolean } = {}) {
    feedCounter += 1;
    const path = `/calendar/ical/${feedCounter}.ics`;
    feeds.serve(path, icsCalendar(today(), events), options);
    const property = await seedProperty(t, org.id, { name: `Loft ${feedCounter}` });
    const created = await owner.post(`/orgs/${org.id}/connections`, {
      propertyId: property._id.toHexString(),
      channel: 'airbnb',
      url: feeds.url(path),
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const connection = created.body as ChannelConnection;
    await waitForFirstSync(t, connection.id);
    return { path, property, connection };
  }

  async function syncNow(connectionId: string): Promise<SyncRun> {
    t.clock.advance(MANUAL_COOLDOWN_MS);
    const response = await owner.post(`/orgs/${org.id}/connections/${connectionId}/sync`);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as SyncRun;
  }

  async function connectionState(connectionId: string): Promise<ChannelConnection> {
    const response = await owner.get(`/orgs/${org.id}/connections/${connectionId}`);
    expect(response.status).toBe(200);
    return response.body as ChannelConnection;
  }

  async function alerts(property: PropertyRecord): Promise<Alert[]> {
    const response = await owner.get(
      `/orgs/${org.id}/alerts?propertyId=${property._id.toHexString()}`,
    );
    return (response.body as Paginated<Alert>).items;
  }

  async function activity(property: PropertyRecord): Promise<ActivityEvent[]> {
    const response = await owner.get(
      `/orgs/${org.id}/activity?propertyId=${property._id.toHexString()}&pageSize=100`,
    );
    return (response.body as Paginated<ActivityEvent>).items;
  }

  const FOUR_STAYS: FeedEvent[] = [
    { uid: 'past@airbnb.com', from: -5, to: -2 },
    { uid: 'soon@airbnb.com', from: 3, to: 6 },
    { uid: 'mid@airbnb.com', from: 10, to: 14 },
    { uid: 'later@airbnb.com', from: 30, to: 33 },
  ];

  it('imports reservations and blocks in the background after connecting', async () => {
    const { property, connection } = await connect([
      ...FOUR_STAYS.slice(0, 2),
      {
        uid: 'code@airbnb.com',
        from: 40,
        to: 44,
        description:
          'Reservation URL: https://www.airbnb.com/hosting/reservations/details/HMQ8Z5W2RT\\nPhone Number (Last 4 Digits): 4821',
      },
      { uid: 'block@airbnb.com', from: 20, to: 22, summary: 'Airbnb (Not available)' },
      { uid: 'echo-1@stayledger.app', from: 50, to: 52, summary: 'Not available' },
    ]);

    const state = await connectionState(connection.id);
    expect(state).toMatchObject({ health: 'healthy', eventCount: 5, lastError: null });
    expect(state.nextSyncAt).not.toBeNull();

    const stored = await byUid(connection.id);
    expect([...stored.keys()].sort()).toEqual([
      'block@airbnb.com',
      'code@airbnb.com',
      'past@airbnb.com',
      'soon@airbnb.com',
    ]);
    expect(stored.get('code@airbnb.com')).toMatchObject({
      kind: 'reservation',
      status: 'confirmed',
      source: 'ical',
      channel: 'airbnb',
      nights: 4,
      externalRef: 'HMQ8Z5W2RT',
      feedSummary: 'Reserved',
      missingCount: 0,
      isDemo: false,
    });
    expect(JSON.stringify([...stored.values()])).not.toContain('4821');
    expect(stored.get('block@airbnb.com')).toMatchObject({
      kind: 'block',
      blockReason: 'platform_block',
      feedSummary: 'Airbnb (Not available)',
    });

    const runs = await owner.get(`/orgs/${org.id}/sync-runs?connectionId=${connection.id}`);
    expect(runs.body.items).toHaveLength(1);
    expect(runs.body.items[0]).toMatchObject({
      trigger: 'initial',
      status: 'success',
      httpStatus: 200,
      error: null,
      stats: { events: 5, added: 4, updated: 0, cancelled: 0, unchanged: 0, ignored: 1 },
    });
    expect((await activity(property)).map((event) => event.summary)).toContain(
      `Airbnb calendar for ${property.name}: 4 new`,
    );
  });

  it('cancels a removed upcoming stay only after two absences and keeps past stays', async () => {
    const { path, property, connection } = await connect(FOUR_STAYS);
    const untouched = (await byUid(connection.id)).get('later@airbnb.com')!.updatedAt;
    feeds.serve(path, icsCalendar(today(), [FOUR_STAYS[1]!, FOUR_STAYS[3]!]));

    const first = await syncNow(connection.id);
    expect(first).toMatchObject({ trigger: 'manual', status: 'success' });
    expect(first.stats).toMatchObject({ unchanged: 2, cancelled: 0 });
    let stored = await byUid(connection.id);
    expect(stored.get('mid@airbnb.com')).toMatchObject({ status: 'confirmed', missingCount: 1 });
    expect(stored.get('past@airbnb.com')).toMatchObject({ status: 'confirmed', missingCount: 0 });
    // Present and unchanged: seen again, but not modified (export feeds stay byte-identical).
    expect(stored.get('later@airbnb.com')?.lastSeenAt?.getTime()).toBeGreaterThan(
      untouched.getTime(),
    );
    expect(stored.get('later@airbnb.com')?.updatedAt).toEqual(untouched);

    // Same body again: still re-imported, because a removal awaits confirmation.
    const second = await syncNow(connection.id);
    expect(second).toMatchObject({ status: 'success' });
    expect(second.stats.cancelled).toBe(1);
    stored = await byUid(connection.id);
    expect(stored.get('mid@airbnb.com')).toMatchObject({
      status: 'cancelled',
      cancellationReason: 'removed_from_feed',
    });
    expect(stored.get('mid@airbnb.com')?.cancelledAt).toBeInstanceOf(Date);
    expect(stored.get('past@airbnb.com')).toMatchObject({ status: 'confirmed' });
    expect((await activity(property)).map((event) => event.summary)).toContain(
      `Airbnb calendar for ${property.name}: 1 cancelled`,
    );

    // The booking comes back (e.g. a cancellation was reverted).
    feeds.serve(path, icsCalendar(today(), FOUR_STAYS.slice(1)));
    const third = await syncNow(connection.id);
    expect(third.stats).toMatchObject({ updated: 1, cancelled: 0 });
    expect((await byUid(connection.id)).get('mid@airbnb.com')).toMatchObject({
      status: 'confirmed',
      cancelledAt: null,
      cancellationReason: null,
      missingCount: 0,
    });
  });

  it('cancels events the feed marks STATUS:CANCELLED and records changed dates', async () => {
    const { path, connection } = await connect(FOUR_STAYS.slice(1));
    feeds.serve(
      path,
      icsCalendar(today(), [
        { ...FOUR_STAYS[1]!, status: 'CANCELLED' },
        { ...FOUR_STAYS[2]!, to: 15 },
        FOUR_STAYS[3]!,
      ]),
    );
    const run = await syncNow(connection.id);
    expect(run.stats).toMatchObject({ cancelled: 1, updated: 1, unchanged: 1 });
    const stored = await byUid(connection.id);
    expect(stored.get('soon@airbnb.com')).toMatchObject({
      status: 'cancelled',
      cancellationReason: 'cancelled_in_feed',
    });
    expect(stored.get('mid@airbnb.com')).toMatchObject({ nights: 5 });
  });

  it('holds back cancellations when the feed suddenly empties', async () => {
    const { path, property, connection } = await connect(FOUR_STAYS);
    feeds.serve(path, icsCalendar(today(), []));

    const run = await syncNow(connection.id);
    expect(run).toMatchObject({ status: 'held_back' });
    expect(await connectionState(connection.id)).toMatchObject({
      health: 'suspicious',
      eventCount: 0,
    });
    const stored = await entries(connection.id);
    expect(stored.every((entry) => entry.status === 'confirmed' && entry.missingCount === 0)).toBe(
      true,
    );
    const open = await alerts(property);
    expect(open).toEqual([
      expect.objectContaining({
        type: 'feed_suspicious',
        severity: 'warning',
        status: 'open',
        connectionId: connection.id,
      }),
    ]);

    // Still empty: still held back, nothing cancelled.
    expect((await syncNow(connection.id)).status).toBe('held_back');
    expect((await entries(connection.id)).every((entry) => entry.status === 'confirmed')).toBe(
      true,
    );

    feeds.serve(path, icsCalendar(today(), FOUR_STAYS));
    expect((await syncNow(connection.id)).status).toBe('not_modified');
    expect((await connectionState(connection.id)).health).toBe('healthy');
    expect((await alerts(property))[0]).toMatchObject({
      type: 'feed_suspicious',
      status: 'resolved',
    });
  });

  it('skips unchanged feeds with conditional requests and content hashes', async () => {
    const { path, connection } = await connect(FOUR_STAYS, { etag: true });

    const conditional = await syncNow(connection.id);
    expect(conditional).toMatchObject({ status: 'not_modified', httpStatus: 304 });
    expect(feeds.requestsTo(path).at(-1)?.headers['if-none-match']).toMatch(/^".+"$/);

    // Same bytes without validator support: recognised by the content hash.
    feeds.serve(path, icsCalendar(today(), FOUR_STAYS));
    const hashed = await syncNow(connection.id);
    expect(hashed).toMatchObject({ status: 'not_modified', httpStatus: 200 });
    expect(hashed.stats).toMatchObject({ added: 0, unchanged: 0 });
  });

  it('reports failing feeds, alerts after two failures and recovers', async () => {
    const { path, property, connection } = await connect(FOUR_STAYS);
    feeds.fail(path, 500);

    const first = await syncNow(connection.id);
    expect(first).toMatchObject({
      status: 'failed',
      httpStatus: 500,
      error: {
        code: 'http_server_error',
        message: SYNC_ERROR_HELP.http_server_error,
        httpStatus: 500,
      },
    });
    expect(await connectionState(connection.id)).toMatchObject({
      health: 'failing',
      consecutiveFailures: 1,
      lastError: { code: 'http_server_error' },
    });
    expect(await alerts(property)).toEqual([]);
    expect((await activity(property)).map((event) => event.type)).toContain(
      'connection.sync_failed',
    );

    const second = await syncNow(connection.id);
    expect(second.error?.code).toBe('http_server_error');
    const failing = await connectionState(connection.id);
    expect(failing.consecutiveFailures).toBe(2);
    expect(JSON.stringify(failing)).not.toContain('Internal details');
    // Backoff: 15-minute interval × 2² failures.
    expect(new Date(failing.nextSyncAt!).getTime() - t.clock.now().getTime()).toBeGreaterThan(
      59 * 60_000,
    );
    expect(await alerts(property)).toEqual([
      expect.objectContaining({
        type: 'feed_failing',
        severity: 'warning',
        status: 'open',
        title: `Calendar feed failing: Airbnb for ${property.name}`,
        message: SYNC_ERROR_HELP.http_server_error,
      }),
    ]);

    feeds.fail(path, 404);
    expect((await syncNow(connection.id)).error).toMatchObject({
      code: 'http_not_found',
      httpStatus: 404,
    });

    feeds.serve(path, icsCalendar(today(), FOUR_STAYS));
    const recovered = await syncNow(connection.id);
    expect(recovered.status).toBe('not_modified');
    expect(await connectionState(connection.id)).toMatchObject({
      health: 'healthy',
      consecutiveFailures: 0,
      lastError: null,
    });
    expect((await alerts(property))[0]).toMatchObject({ type: 'feed_failing', status: 'resolved' });
    expect((await activity(property)).map((event) => event.type)).toContain('connection.recovered');
    // Entries survived the outage untouched.
    expect((await entries(connection.id)).every((entry) => entry.status === 'confirmed')).toBe(
      true,
    );
  });

  it('rate-limits manual syncs per connection', async () => {
    const { connection } = await connect(FOUR_STAYS);
    await syncNow(connection.id);
    const tooSoon = await owner.post(`/orgs/${org.id}/connections/${connection.id}/sync`);
    expect(tooSoon.status).toBe(429);
    expect(tooSoon.body.code).toBe('rate_limited');
    await syncNow(connection.id);
  });

  it('lists sync runs newest first with filters', async () => {
    const { property, connection } = await connect(FOUR_STAYS);
    await syncNow(connection.id);
    const all = await owner.get(
      `/orgs/${org.id}/sync-runs?propertyId=${property._id.toHexString()}`,
    );
    expect(all.status).toBe(200);
    expect((all.body as Paginated<SyncRun>).items.map((run) => run.trigger)).toEqual([
      'manual',
      'initial',
    ]);
    const filtered = await owner.get(
      `/orgs/${org.id}/sync-runs?connectionId=${connection.id}&status=not_modified&pageSize=1`,
    );
    expect(filtered.body).toMatchObject({ total: 1, page: 1, pageSize: 1 });
    expect((await owner.get(`/orgs/${org.id}/sync-runs?status=bogus`)).status).toBe(422);
  });

  it('claims due connections in the scheduler and skips paused ones', async () => {
    const { connection } = await connect(FOUR_STAYS);
    const paused = await connect(FOUR_STAYS);
    await owner.patch(`/orgs/${org.id}/connections/${paused.connection.id}`, { paused: true });
    const model = t.connection.model<ConnectionModel>(ConnectionModel.name);
    await model.updateMany(
      { _id: { $in: [connection.id, paused.connection.id].map((id) => new Types.ObjectId(id)) } },
      { $set: { nextSyncAt: new Date(t.clock.now().getTime() - 1000) } },
    );

    await t.app.get(SyncScheduler).drain();

    const runs = async (id: string) =>
      ((await owner.get(`/orgs/${org.id}/sync-runs?connectionId=${id}`)).body as Paginated<SyncRun>)
        .items;
    expect((await runs(connection.id)).map((run) => run.trigger)).toEqual(['schedule', 'initial']);
    expect(await runs(paused.connection.id)).toHaveLength(1);
    const record = await model.findById(connection.id).lean();
    expect(record).toMatchObject({ leaseUntil: null, leaseOwner: null });
    expect(record!.nextSyncAt.getTime()).toBeGreaterThan(t.clock.now().getTime());
  });

  it('pauses connections when their property is archived', async () => {
    const { property, connection } = await connect(FOUR_STAYS);
    await t.connection
      .model('Property')
      .updateOne(
        { _id: property._id },
        { $set: { status: 'archived', archivedAt: t.clock.now() } },
      );
    await t.app.get(EventBus).publish('property.archived', {
      organizationId: org.id,
      propertyId: property._id.toHexString(),
    });
    expect(await connectionState(connection.id)).toMatchObject({
      paused: true,
      health: 'paused',
      nextSyncAt: null,
    });
    t.clock.advance(MANUAL_COOLDOWN_MS);
    expect((await owner.post(`/orgs/${org.id}/connections/${connection.id}/sync`)).status).toBe(
      409,
    );
    const resume = await owner.patch(`/orgs/${org.id}/connections/${connection.id}`, {
      paused: false,
    });
    expect(resume.status).toBe(409);
  });
});
