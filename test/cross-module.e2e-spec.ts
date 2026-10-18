import {
  type ActivityEvent,
  addDays,
  type Alert,
  type ChannelConnection,
  type ComplianceStatus,
  type Conflict,
  type DashboardSummary,
  diffDays,
  type ExportFeed,
  type Organization,
  type Paginated,
  type Property,
  type Reservation,
  type SyncRun,
  todayIn,
} from '@stayledger/contracts';
import { Types } from 'mongoose';
import request from 'supertest';
import { EventBus } from '../src/common/events/event-bus.js';
import { ConflictSweeper } from '../src/reservations/conflicts/conflict-sweeper.js';
import {
  Reservation as ReservationModel,
  type ReservationRecord,
} from '../src/reservations/reservation.schema.js';
import { createOrganization, signUpVerified } from './support/factories.js';
import {
  type FeedEvent,
  IcalTestServer,
  icsCalendar,
  waitForFirstSync,
} from './support/ical-server.js';
import { createTestApp, type TestApp, type TestClient } from './support/test-app.js';

/** Every stay below falls in 2026. */
const NOW = '2026-10-18T09:00:00Z';
const TIMEZONE = 'Europe/London';
const MANUAL_COOLDOWN_MS = 61_000;
const CLOSED = 'CLOSED - Not available';

/**
 * Flows that cross module boundaries: calendar sync → conflicts, alerts and
 * night counts; export feeds → echo recognition (including copies of our
 * night-cap block and feeds being retired); member reclassification → syncs;
 * connection removal → conflicts; feed alerts → email; property archiving →
 * feed alerts; connection health → property cards.
 */
describe('Cross-module flows', () => {
  let t: TestApp;
  let feeds: IcalTestServer;
  let owner: TestClient;
  let ownerEmail: string;
  let org: Organization;
  let feedCounter = 0;

  beforeAll(async () => {
    t = await createTestApp();
    t.clock.set(NOW);
    feeds = new IcalTestServer();
    await feeds.start();
    const signedIn = await signUpVerified(t, { name: 'Olivia Owner' });
    owner = signedIn.client;
    ownerEmail = signedIn.email;
    org = await createOrganization(owner, 'Harbour Stays');
  });

  afterAll(async () => {
    await feeds.stop();
    await t.close();
  });

  const day = (offset: number) => addDays(todayIn(TIMEZONE, t.clock.now()), offset);

  async function ok<T>(response: Promise<{ status: number; body: unknown }>, status = 200) {
    const result = await response;
    expect(result.status, JSON.stringify(result.body)).toBe(status);
    return result.body as T;
  }

  function createProperty(name: string): Promise<Property> {
    return ok<Property>(
      owner.post(`/orgs/${org.id}/properties`, {
        name,
        address: { city: 'London', country: 'GB' },
        timezone: TIMEZONE,
        unitType: 'entire_home',
      }),
      201,
    );
  }

  function addEntry(property: Property, from: number, to: number, body: object = {}) {
    return ok<Reservation>(
      owner.post(`/orgs/${org.id}/reservations`, {
        propertyId: property.id,
        kind: 'reservation',
        channel: 'direct',
        checkIn: day(from),
        checkOut: day(to),
        ...body,
      }),
      201,
    );
  }

  /** Connects a calendar served by the test host and waits for its first sync. */
  async function connect(property: Property, channel: string, events: FeedEvent[]) {
    feedCounter += 1;
    const path = `/feeds/${channel}-${feedCounter}.ics`;
    feeds.serve(path, icsCalendar(day(0), events));
    const connection = await ok<ChannelConnection>(
      owner.post(`/orgs/${org.id}/connections`, {
        propertyId: property.id,
        channel,
        url: feeds.url(path),
      }),
      201,
    );
    await waitForFirstSync(t, connection.id);
    return { path, connection };
  }

  function syncNow(connection: ChannelConnection): Promise<SyncRun> {
    t.clock.advance(MANUAL_COOLDOWN_MS);
    return ok<SyncRun>(owner.post(`/orgs/${org.id}/connections/${connection.id}/sync`));
  }

  function exportFeed(property: Property, destination: string, includeBlocks = true) {
    return ok<ExportFeed>(
      owner.post(`/orgs/${org.id}/export-feeds`, {
        propertyId: property.id,
        destination,
        includeBlocks,
      }),
      201,
    );
  }

  function track(property: Property, priorNights: number) {
    return ok<ComplianceStatus>(
      owner.put(`/orgs/${org.id}/properties/${property.id}/compliance`, {
        jurisdiction: 'GB-LND',
        priorNights,
      }),
    );
  }

  function compliance(property: Property) {
    return ok<ComplianceStatus>(owner.get(`/orgs/${org.id}/properties/${property.id}/compliance`));
  }

  async function conflicts(property: Property): Promise<Conflict[]> {
    const page = await ok<Paginated<Conflict>>(
      owner.get(`/orgs/${org.id}/conflicts?propertyId=${property.id}`),
    );
    return page.items;
  }

  async function openAlerts(property: Property): Promise<Alert[]> {
    const page = await ok<Paginated<Alert>>(
      owner.get(`/orgs/${org.id}/alerts?status=open&propertyId=${property.id}&pageSize=100`),
    );
    return page.items;
  }

  /** The property's entries imported from calendar feeds, cancelled ones included. */
  async function importedEntries(property: Property): Promise<Reservation[]> {
    const page = await ok<Paginated<Reservation>>(
      owner.get(`/orgs/${org.id}/reservations?propertyId=${property.id}&source=ical`),
    );
    return page.items;
  }

  async function latestActivity(property: Property): Promise<ActivityEvent | undefined> {
    const page = await ok<Paginated<ActivityEvent>>(
      owner.get(`/orgs/${org.id}/activity?propertyId=${property.id}`),
    );
    return page.items[0];
  }

  /** Days from today to 1 January next year: the end of a night-cap limit block. */
  function daysToYearEnd(): number {
    const today = day(0);
    return diffDays(today, `${Number(today.slice(0, 4)) + 1}-01-01`);
  }

  /** The UIDs and first nights (YYYYMMDD) an export feed currently publishes. */
  async function publishedEvents(feed: ExportFeed): Promise<{ uid: string; start: string }[]> {
    const response = await request(t.app.getHttpServer()).get(new URL(feed.url!).pathname);
    expect(response.status).toBe(200);
    return response.text
      .split('BEGIN:VEVENT\r\n')
      .slice(1)
      .map((block) => ({
        uid: /UID:(.+)\r\n/.exec(block)?.[1] ?? '',
        start: /DTSTART;VALUE=DATE:(\d{8})/.exec(block)?.[1] ?? '',
      }));
  }

  it('turns a synced booking into a conflict, a critical email and a fresh night count', async () => {
    const property = await createProperty('Harbour Flat');
    await addEntry(property, 10, 14);
    expect((await track(property, 60)).level).toBe('ok');

    const { path, connection } = await connect(property, 'airbnb', [
      { uid: 'overlap@airbnb.com', from: 12, to: 16 },
      { uid: 'later@airbnb.com', from: 60, to: 62 },
    ]);

    expect(await conflicts(property)).toMatchObject([
      {
        type: 'double_booking',
        status: 'open',
        overlapStart: day(12),
        overlapEnd: day(14),
        channels: expect.arrayContaining(['direct', 'airbnb']),
      },
    ]);
    expect((await openAlerts(property)).map((alert) => alert.type).sort()).toEqual([
      'cap_approaching',
      'double_booking',
    ]);
    // Parties are named in id order, and the synced entry's id is assigned by the database.
    expect(t.mailbox.last(ownerEmail, 'Double booking at Harbour Flat').text).toMatch(
      /(Direct and Airbnb|Airbnb and Direct) reservations overlap/,
    );
    expect(await compliance(property)).toMatchObject({
      level: 'approaching',
      bookedNights: 4 + 4 + 2,
      totalNights: 70,
    });

    // The guest cancels on Airbnb: the event disappears and is cancelled after two absences.
    feeds.serve(path, icsCalendar(day(0), [{ uid: 'later@airbnb.com', from: 60, to: 62 }]));
    expect((await syncNow(connection)).stats.cancelled).toBe(0);
    expect((await syncNow(connection)).stats.cancelled).toBe(1);

    expect((await conflicts(property)).map((conflict) => conflict.status)).toEqual(['resolved']);
    expect(await openAlerts(property)).toEqual([]);
    expect(await compliance(property)).toMatchObject({ level: 'ok', totalNights: 66 });
  });

  it('neither alerts on nor counts twice a platform echoing our export feed', async () => {
    const property = await createProperty('Dock House');
    await addEntry(property, 20, 25);
    await track(property, 0);

    // Booking.com publishes the dates it closed for our stay as its own.
    await connect(property, 'booking_com', [
      { uid: 'closed-1@booking.com', from: 20, to: 25, summary: CLOSED },
    ]);
    // Without an export feed to Booking.com, those dates are a genuine double booking.
    expect((await conflicts(property)).map((c) => [c.type, c.status])).toEqual([
      ['double_booking', 'open'],
    ]);

    await exportFeed(property, 'booking_com');
    expect((await conflicts(property)).map((c) => c.status)).toEqual(['resolved']);
    expect(await compliance(property)).toMatchObject({
      bookedNights: 5,
      byChannel: [{ channel: 'direct', nights: 5 }],
    });
    expect((await openAlerts(property)).map((alert) => alert.type)).toEqual([]);

    // Lists and the calendar label the copy as such.
    const listed = await ok<Paginated<Reservation>>(
      owner.get(`/orgs/${org.id}/reservations?propertyId=${property.id}`),
    );
    // Both have the same dates, so their order is not defined (imported ids come from the server).
    expect(listed.items.map((entry) => [entry.channel, entry.echo]).sort()).toEqual([
      ['booking_com', true],
      ['direct', false],
    ]);
    const calendar = await ok<{ entries: Reservation[] }>(
      owner.get(`/orgs/${org.id}/calendar?from=${day(0)}&to=${day(60)}&propertyIds=${property.id}`),
    );
    expect(calendar.entries.filter((entry) => entry.echo).map((entry) => entry.channel)).toEqual([
      'booking_com',
    ]);
  });

  it('does not show echoes as guests on the dashboard or property cards', async () => {
    const property = await createProperty('Slipway Lodge');
    await exportFeed(property, 'booking_com');
    await addEntry(property, 0, 3, { guestName: 'Ada Arrival' });
    await connect(property, 'booking_com', [
      { uid: 'tonight@booking.com', from: 0, to: 3, summary: CLOSED },
    ]);

    const dashboard = await ok<DashboardSummary>(owner.get(`/orgs/${org.id}/dashboard`));
    const here = (stays: DashboardSummary['upcomingArrivals']) =>
      stays.filter((stay) => stay.propertyId === property.id).map((stay) => stay.channel);
    expect(here(dashboard.upcomingArrivals)).toEqual(['direct']);
    expect(here(dashboard.upcomingDepartures)).toEqual(['direct']);
    expect(dashboard.inHouseTonight).toBe(1);
    const card = await ok<Property>(owner.get(`/orgs/${org.id}/properties/${property.id}`));
    expect(card.stats.upcomingReservations).toBe(1);
  });

  it('keeps past echoes of a removed calendar out of conflict detection', async () => {
    const property = await createProperty('Quay Cottage');
    await exportFeed(property, 'booking_com');
    await addEntry(property, -10, -6);
    const { connection } = await connect(property, 'booking_com', [
      { uid: 'past@booking.com', from: -10, to: -6, summary: CLOSED },
    ]);
    expect(await conflicts(property)).toEqual([]);
    t.mailbox.clear();

    await ok(owner.delete(`/orgs/${org.id}/connections/${connection.id}`), 204);

    // The past entry is kept, detached from the removed connection, and is still an echo.
    const kept = await ok<Paginated<{ source: string; connectionId: string | null }>>(
      owner.get(`/orgs/${org.id}/reservations?propertyId=${property.id}&source=ical`),
    );
    expect(kept.items).toMatchObject([{ source: 'ical', connectionId: null }]);
    expect(await conflicts(property)).toEqual([]);
    // Past overlaps never raise conflicts anyway; the night count shows it is still an echo.
    expect((await compliance(property)).bookedNights).toBe(4);
    expect(await openAlerts(property)).toEqual([]);
    expect(t.mailbox.messages).toEqual([]);
  });

  it('only treats overlaps with blocks as echoes when the export feed publishes blocks', async () => {
    const property = await createProperty('Lighthouse Loft');
    await addEntry(property, 40, 44, { kind: 'block', blockReason: 'owner_stay' });
    const feed = await exportFeed(property, 'booking_com', false);

    // Booking.com never received the owner stay, so its booking on those nights is real.
    await connect(property, 'booking_com', [
      { uid: 'guest@booking.com', from: 40, to: 44, summary: CLOSED },
    ]);
    const [conflict] = await conflicts(property);
    expect(conflict).toMatchObject({ type: 'reservation_overlaps_block', status: 'open' });

    const path = `/orgs/${org.id}/export-feeds/${feed.id}`;
    await ok(owner.patch(path, { includeBlocks: true }));
    expect(await conflicts(property)).toMatchObject([{ id: conflict!.id, status: 'resolved' }]);

    await ok(owner.patch(path, { includeBlocks: false }));
    expect(await conflicts(property)).toMatchObject([{ id: conflict!.id, status: 'open' }]);
  });

  it('never re-publishes echoes, so platforms release cancelled dates', async () => {
    const property = await createProperty('Mooring House');
    const toAirbnb = await exportFeed(property, 'airbnb');
    const toBooking = await exportFeed(property, 'booking_com');
    const direct = await addEntry(property, 5, 9);
    const hold = { uid: 'hold@airbnb.com', summary: 'Airbnb (Not available)' };
    // Both platforms close the direct stay's dates; Booking.com also has a guest of its own.
    const airbnb = await connect(property, 'airbnb', [{ ...hold, from: 5, to: 9 }]);
    await connect(property, 'booking_com', [
      { uid: 'closed@booking.com', from: 5, to: 9, summary: CLOSED },
      { uid: 'guest@booking.com', from: 20, to: 23, summary: CLOSED },
    ]);
    const published = async (feed: ExportFeed) => {
      const response = await request(t.app.getHttpServer()).get(new URL(feed.url!).pathname);
      expect(response.status).toBe(200);
      return [...response.text.matchAll(/DTSTART;VALUE=DATE:(\d{8})\r\nDTEND/g)].map(
        (match) => match[1],
      );
    };
    const ymd = (offset: number) => day(offset).replaceAll('-', '');
    expect(await published(toAirbnb)).toEqual([ymd(5), ymd(20)]);
    expect(await published(toBooking)).toEqual([ymd(5)]);

    // Airbnb mirrors the Booking.com guest: that guest is still published to Airbnb.
    feeds.serve(
      airbnb.path,
      icsCalendar(day(0), [
        { ...hold, from: 5, to: 9 },
        { uid: 'mirror@airbnb.com', from: 20, to: 23, summary: 'Airbnb (Not available)' },
      ]),
    );
    await syncNow(airbnb.connection);
    expect(await published(toAirbnb)).toEqual([ymd(5), ymd(20)]);
    expect(await published(toBooking)).toEqual([ymd(5)]);

    // The direct guest cancels. Neither platform's copy keeps the other one closed.
    await ok(owner.post(`/orgs/${org.id}/reservations/${direct.id}/cancel`));
    expect(await published(toAirbnb)).toEqual([ymd(20)]);
    feeds.serve(
      airbnb.path,
      icsCalendar(day(0), [
        { uid: 'mirror@airbnb.com', from: 20, to: 23, summary: 'Airbnb (Not available)' },
      ]),
    );
    await syncNow(airbnb.connection);
    await syncNow(airbnb.connection);
    expect(await published(toBooking)).toEqual([]);
  });

  it('reopens a dismissed warning when the platform block becomes a booking', async () => {
    const property = await createProperty('Ferry Cabin');
    await addEntry(property, 50, 54);
    const blocked = { uid: 'hold@airbnb.com', from: 52, to: 55 };
    const { path, connection } = await connect(property, 'airbnb', [
      { ...blocked, summary: 'Airbnb (Not available)' },
    ]);
    const [warning] = await conflicts(property);
    expect(warning).toMatchObject({ type: 'reservation_overlaps_block', status: 'open' });
    await ok(owner.post(`/orgs/${org.id}/conflicts/${warning!.id}/dismiss`));
    expect(await openAlerts(property)).toEqual([]);

    // The pending request behind the block is accepted: Airbnb now shows "Reserved".
    feeds.serve(path, icsCalendar(day(0), [{ ...blocked, summary: 'Reserved' }]));
    expect((await syncNow(connection)).stats.updated).toBe(1);
    expect(await conflicts(property)).toMatchObject([
      { id: warning!.id, type: 'double_booking', status: 'open', resolvedAt: null },
    ]);
    expect(await openAlerts(property)).toMatchObject([
      { type: 'double_booking', severity: 'critical', conflictId: warning!.id },
    ]);
    expect(t.mailbox.last(ownerEmail, 'Double booking at Ferry Cabin')).toBeDefined();
  });

  it('resolves every alert of an archived property, including its feed alerts', async () => {
    const property = await createProperty('Breakwater Barn');
    await addEntry(property, 2, 6);
    await addEntry(property, 4, 8, { channel: 'vrbo' });
    const { path, connection } = await connect(property, 'airbnb', []);
    feeds.fail(path, 500);
    await syncNow(connection);
    await syncNow(connection);
    expect((await openAlerts(property)).map((alert) => alert.type).sort()).toEqual([
      'double_booking',
      'feed_failing',
    ]);

    await ok(owner.post(`/orgs/${org.id}/properties/${property.id}/archive`));
    expect(await openAlerts(property)).toEqual([]);
    expect(
      await ok<ChannelConnection>(owner.get(`/orgs/${org.id}/connections/${connection.id}`)),
    ).toMatchObject({ paused: true, health: 'paused' });
  });

  it('emails the team once when a failing feed becomes critical', async () => {
    const property = await createProperty('Anchor House');
    const { path, connection } = await connect(property, 'airbnb', []);
    feeds.fail(path, 404);
    const emails = () =>
      t.mailbox.messages.filter((message) =>
        message.subject.endsWith('Calendar feed failing: Airbnb for Anchor House'),
      ).length;

    for (let failures = 1; failures <= 5; failures += 1) await syncNow(connection);
    expect(await openAlerts(property)).toMatchObject([
      { type: 'feed_failing', severity: 'warning' },
    ]);
    expect(emails()).toBe(0);

    await syncNow(connection);
    expect(await openAlerts(property)).toMatchObject([
      { type: 'feed_failing', severity: 'critical' },
    ]);
    expect(emails()).toBe(1);
    await syncNow(connection);
    expect(emails()).toBe(1);
  });

  it('reports calendar health on property cards as the connection list does', async () => {
    const property = await createProperty('Pier Studio');
    const { connection } = await connect(property, 'airbnb', [
      { uid: 'stay@airbnb.com', from: 5, to: 8 },
    ]);
    const card = () => ok<Property>(owner.get(`/orgs/${org.id}/properties/${property.id}`));
    expect((await card()).stats).toMatchObject({ connections: 1, syncHealth: 'healthy' });

    // No successful fetch for over three hours.
    t.clock.advance(181 * 60_000);
    const listed = await ok<ChannelConnection>(
      owner.get(`/orgs/${org.id}/connections/${connection.id}`),
    );
    expect(listed.health).toBe('stale');
    expect((await card()).stats.syncHealth).toBe('stale');
    const dashboard = await ok<DashboardSummary>(owner.get(`/orgs/${org.id}/dashboard`));
    expect(dashboard.connections.healthy).toBe(0);
  });
  it('keeps a member’s reclassification of a date-only event across syncs', async () => {
    const property = await createProperty('Wharf Rooms');
    await addEntry(property, 30, 33);
    await track(property, 0);
    const closure = { uid: 'closure@booking.com', summary: CLOSED };
    const { path, connection } = await connect(property, 'booking_com', [
      { ...closure, from: 31, to: 35 },
    ]);
    // Booking.com publishes closures like bookings: counted, and a double booking.
    expect((await conflicts(property)).map((c) => [c.type, c.status])).toEqual([
      ['double_booking', 'open'],
    ]);
    expect((await compliance(property)).bookedNights).toBe(3 + 4);

    const [entry] = await importedEntries(property);
    const marked = await ok<Reservation>(
      owner.patch(`/orgs/${org.id}/reservations/${entry!.id}`, { kind: 'block' }),
    );
    expect(marked).toMatchObject({
      kind: 'block',
      blockReason: 'platform_block',
      channel: 'booking_com',
      classifiedByMember: true,
    });
    expect(await latestActivity(property)).toMatchObject({
      type: 'reservation.updated',
      actor: { type: 'user' },
      summary: expect.stringMatching(
        /^Booking\.com reservation at Wharf Rooms \(.+\) marked as a closure, not a stay$/,
      ),
    });
    // Conflicts and night counts follow at once.
    expect((await conflicts(property)).map((c) => [c.type, c.status])).toEqual([
      ['reservation_overlaps_block', 'open'],
    ]);
    expect((await compliance(property)).bookedNights).toBe(3);

    // The closure is extended on Booking.com: dates follow the feed, the kind stays.
    feeds.serve(path, icsCalendar(day(0), [{ ...closure, from: 31, to: 37 }]));
    expect((await syncNow(connection)).stats.updated).toBe(1);
    expect(await importedEntries(property)).toMatchObject([
      {
        id: entry!.id,
        kind: 'block',
        blockReason: 'platform_block',
        classifiedByMember: true,
        checkOut: day(37),
      },
    ]);

    // It leaves the feed (cancelled after two absences) and comes back: still a closure.
    feeds.serve(path, icsCalendar(day(0), []));
    await syncNow(connection);
    expect((await syncNow(connection)).stats.cancelled).toBe(1);
    feeds.serve(path, icsCalendar(day(0), [{ ...closure, from: 31, to: 37 }]));
    expect((await syncNow(connection)).stats.updated).toBe(1);
    expect(await importedEntries(property)).toMatchObject([
      { id: entry!.id, status: 'confirmed', kind: 'block', classifiedByMember: true },
    ]);
    expect((await compliance(property)).bookedNights).toBe(3);

    // Marked as a booking again, it counts and double-books once more.
    const booked = await ok<Reservation>(
      owner.patch(`/orgs/${org.id}/reservations/${entry!.id}`, { kind: 'reservation' }),
    );
    expect(booked).toMatchObject({
      kind: 'reservation',
      blockReason: null,
      classifiedByMember: true,
    });
    expect((await latestActivity(property))?.summary).toMatch(
      /^Booking\.com block at Wharf Rooms \(.+\) marked as a booking$/,
    );
    expect((await conflicts(property)).map((c) => [c.type, c.status])).toEqual([
      ['double_booking', 'open'],
    ]);
    expect((await compliance(property)).bookedNights).toBe(3 + 6);
  });

  it('neither counts nor flags a date-only platform’s copy of our night-cap block', async () => {
    const property = await createProperty('Limit Lodge');
    const stay = await addEntry(property, 5, 13);
    const toBooking = await exportFeed(property, 'booking_com');
    // London caps at 90 nights; with a 2-night buffer, 88 closes every platform.
    expect(
      await ok<ComplianceStatus>(
        owner.put(`/orgs/${org.id}/properties/${property.id}/compliance`, {
          jurisdiction: 'GB-LND',
          priorNights: 80,
          enforceInExportFeeds: true,
          bufferNights: 2,
        }),
      ),
    ).toMatchObject({ totalNights: 88, enforcementActive: true });
    const limitUid = `limit-${property.id}-${day(0).slice(0, 4)}@stayledger.app`;
    expect(await publishedEvents(toBooking)).toContainEqual({
      uid: limitUid,
      start: day(0).replaceAll('-', ''),
    });

    // Booking.com publishes the closed rest of the year as its own unavailable range.
    const toYearEnd = daysToYearEnd();
    const { path, connection } = await connect(property, 'booking_com', [
      { uid: 'year-closed@booking.com', from: 0, to: toYearEnd, summary: CLOSED },
    ]);
    const [copy] = await importedEntries(property);
    expect(copy).toMatchObject({ kind: 'reservation', checkOut: day(toYearEnd) });
    const stored = await t.connection
      .model<ReservationModel>(ReservationModel.name)
      .findById(copy!.id)
      .lean<ReservationRecord>();
    expect(stored?.limitEcho).toBe(true);

    // Not a stay: no nights, no double booking with the stay it spans, not a guest.
    expect(await compliance(property)).toMatchObject({
      bookedNights: 8,
      totalNights: 88,
      byChannel: [{ channel: 'direct', nights: 8 }],
    });
    expect(await conflicts(property)).toEqual([]);
    expect((await openAlerts(property)).map((alert) => alert.type)).not.toContain('double_booking');
    const card = await ok<Property>(owner.get(`/orgs/${org.id}/properties/${property.id}`));
    expect(card.stats.upcomingReservations).toBe(1);
    // Never re-published to other platforms either.
    const toAny = await exportFeed(property, 'any');
    expect((await publishedEvents(toAny)).map((event) => event.uid)).toEqual([
      `${stay.id}@stayledger.app`,
      limitUid,
    ]);

    // The guest cancels: the count drops below the threshold and enforcement ends.
    await ok(owner.post(`/orgs/${org.id}/reservations/${stay.id}/cancel`));
    expect(await compliance(property)).toMatchObject({
      bookedNights: 0,
      totalNights: 80,
      enforcementActive: false,
    });
    expect(await publishedEvents(toBooking)).toEqual([]);

    // Booking.com then reopens the dates, and its copy is cancelled like any other entry.
    feeds.serve(path, icsCalendar(day(0), []));
    await syncNow(connection);
    expect((await syncNow(connection)).stats.cancelled).toBe(1);
    expect(await importedEntries(property)).toMatchObject([
      { id: copy!.id, status: 'cancelled', cancellationReason: 'removed_from_feed' },
    ]);
  });

  // Moves the clock two days on: keep it last.
  it('keeps recognising echoes of a deleted export feed for 48 hours', async () => {
    const property = await createProperty('Retired Rooms');
    await addEntry(property, 15, 18);
    const feed = await exportFeed(property, 'booking_com');
    await connect(property, 'booking_com', [
      { uid: 'copy@booking.com', from: 15, to: 18, summary: CLOSED },
    ]);
    expect(await conflicts(property)).toEqual([]);
    t.mailbox.clear();

    await ok(owner.delete(`/orgs/${org.id}/export-feeds/${feed.id}`), 204);
    // Booking.com still shows our stay until it notices the feed is gone: still an echo.
    expect(await conflicts(property)).toEqual([]);
    expect(await compliance(property)).toMatchObject({ bookedNights: 3 });

    // Two days on, a copy still on the platform is a booking of its own. The
    // retired feed is still stored (the TTL monitor has not run): echo
    // detection ignores it by age.
    t.clock.advance(48 * 60 * 60_000 + 60_000);
    const retired = await t.connection
      .collection('export_feeds')
      .findOne({ _id: new Types.ObjectId(feed.id) });
    expect(retired?.['retiredAt']).toBeInstanceOf(Date);
    await t.app.get(EventBus).publish('reservations.changed', {
      organizationId: org.id,
      propertyIds: [property.id],
      cause: 'sync',
    });
    expect((await conflicts(property)).map((c) => [c.type, c.status])).toEqual([
      ['double_booking', 'open'],
    ]);
    expect(await compliance(property)).toMatchObject({ bookedNights: 6 });
    expect(t.mailbox.last(ownerEmail, 'Double booking at Retired Rooms')).toBeDefined();
  });
  function enforce(property: Property, priorNights: number) {
    return ok<ComplianceStatus>(
      owner.put(`/orgs/${org.id}/properties/${property.id}/compliance`, {
        jurisdiction: 'GB-LND',
        priorNights,
        enforceInExportFeeds: true,
        bufferNights: 2,
      }),
    );
  }

  /** Nights from today to 1 January, the end of our limit block. */
  const nightsToYearEnd = () => diffDays(day(0), `${Number(day(0).slice(0, 4)) + 1}-01-01`);

  it('never lets a copy of the limit block hide a genuine stay or switch enforcement off', async () => {
    const property = await createProperty('Limit Cover House');
    await exportFeed(property, 'any');
    await enforce(property, 80);
    // A genuine Vrbo booking: 80 + 8 nights reaches the cap minus the buffer.
    await connect(property, 'vrbo', [
      { uid: 'guest@vrbo.com', from: 20, to: 28, summary: 'Reserved' },
    ]);
    expect(await compliance(property)).toMatchObject({ bookedNights: 8, enforcementActive: true });

    // Booking.com re-publishes our limit block; it must not swallow the Vrbo stay.
    await connect(property, 'booking_com', [
      { uid: 'year@booking.com', from: 0, to: nightsToYearEnd(), summary: CLOSED },
    ]);
    expect(await compliance(property)).toMatchObject({
      bookedNights: 8,
      totalNights: 88,
      enforcementActive: true,
    });
  });

  it('recognises a copy of the limit block that the platform shows from before today', async () => {
    const property = await createProperty('Limit Lag House');
    const stay = await addEntry(property, 5, 13);
    await exportFeed(property, 'booking_com');
    await enforce(property, 80);
    await connect(property, 'booking_com', [
      { uid: 'year@booking.com', from: -1, to: nightsToYearEnd(), summary: CLOSED },
    ]);
    expect(await compliance(property)).toMatchObject({ bookedNights: 8, enforcementActive: true });
    expect(await conflicts(property)).toEqual([]);

    // A real cancellation drops the count below the threshold and enforcement ends.
    await ok(owner.post(`/orgs/${org.id}/reservations/${stay.id}/cancel`));
    expect(await compliance(property)).toMatchObject({
      bookedNights: 0,
      totalNights: 80,
      enforcementActive: false,
    });
  });

  it('reports a platform copy as a double booking once the retired feed’s grace period is over', async () => {
    const property = await createProperty('Grace End House');
    await addEntry(property, 15, 18);
    const feed = await exportFeed(property, 'booking_com');
    await connect(property, 'booking_com', [
      { uid: 'copy@booking.com', from: 15, to: 18, summary: CLOSED },
    ]);
    await ok(owner.delete(`/orgs/${org.id}/export-feeds/${feed.id}`), 204);
    expect(await conflicts(property)).toEqual([]);

    // Nothing in the calendar changes when the grace period ends: the hourly sweep notices.
    const later = 49 * 60 * 60_000;
    t.clock.advance(later);
    try {
      await t.app.get(ConflictSweeper).sweep();
      const open = await conflicts(property);
      expect(open.map((conflict) => [conflict.type, conflict.status])).toEqual([
        ['double_booking', 'open'],
      ]);
    } finally {
      t.clock.advance(-later);
    }
  });
});
