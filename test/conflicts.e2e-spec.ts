import {
  type ActivityEvent,
  addDays,
  type Alert,
  type Conflict,
  diffDays,
  type Organization,
  type Paginated,
  type Property,
  type Reservation,
  todayIn,
} from '@stayledger/contracts';
import { Types } from 'mongoose';
import { EventBus } from '../src/common/events/event-bus.js';
import { ConflictSweeper } from '../src/reservations/conflicts/conflict-sweeper.js';
import { addMember, createOrganization, signUpVerified } from './support/factories.js';
import { createTestApp, type TestApp, type TestClient } from './support/test-app.js';

describe('Conflict detection', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  async function workspace(name = 'Canal Stays') {
    const owner = await signUpVerified(t);
    const org = await createOrganization(owner.client, name);
    const property = await createProperty(owner.client, org, 'Canal House');
    return { owner, org, property };
  }

  async function createProperty(client: TestClient, org: Organization, name: string) {
    const response = await client.post(`/orgs/${org.id}/properties`, {
      name,
      address: { city: 'Amsterdam', country: 'NL' },
      timezone: 'Europe/Amsterdam',
      unitType: 'entire_home',
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as Property;
  }

  async function reserve(
    client: TestClient,
    org: Organization,
    property: Property,
    body: Record<string, unknown>,
  ): Promise<Reservation> {
    const response = await client.post(`/orgs/${org.id}/reservations`, {
      propertyId: property.id,
      kind: 'reservation',
      channel: 'direct',
      ...body,
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as Reservation;
  }

  /** An Airbnb "Not available" event as the calendar sync would have imported it. */
  async function insertAirbnbBlock(
    org: Organization,
    property: Property,
    checkIn: string,
    checkOut: string,
  ): Promise<Types.ObjectId> {
    const now = new Date();
    const { insertedId } = await t.connection.collection('reservations').insertOne({
      organizationId: new Types.ObjectId(org.id),
      propertyId: new Types.ObjectId(property.id),
      kind: 'block',
      status: 'confirmed',
      source: 'ical',
      channel: 'airbnb',
      checkIn,
      checkOut,
      nights: diffDays(checkIn, checkOut),
      guestName: null,
      guestCount: null,
      externalRef: null,
      feedSummary: 'Airbnb (Not available)',
      notes: null,
      blockReason: 'platform_block',
      connectionId: new Types.ObjectId(),
      externalUid: `${new Types.ObjectId().toHexString()}@airbnb.com`,
      cancelledAt: null,
      cancellationReason: null,
      firstSeenAt: now,
      lastSeenAt: now,
      missingCount: 0,
      isDemo: false,
      createdBy: null,
      createdAt: now,
      updatedAt: now,
    });
    return insertedId;
  }

  /** What the sync engine announces after importing changes. */
  function syncFinished(org: Organization, property: Property): Promise<void> {
    return t.app.get(EventBus).publish('reservations.changed', {
      organizationId: org.id,
      propertyIds: [property.id],
      cause: 'sync',
    });
  }

  async function conflicts(client: TestClient, org: Organization, query = '') {
    const response = await client.get(`/orgs/${org.id}/conflicts${query}`);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as Paginated<Conflict>;
  }

  async function alertFor(client: TestClient, org: Organization, conflictId: string) {
    const response = await client.get(`/orgs/${org.id}/alerts?pageSize=100`);
    return (response.body as Paginated<Alert>).items.filter((a) => a.conflictId === conflictId);
  }

  async function activityTypes(client: TestClient, org: Organization) {
    const response = await client.get(`/orgs/${org.id}/activity?pageSize=100`);
    return (response.body as Paginated<ActivityEvent>).items.map((event) => event.type);
  }

  async function patch(client: TestClient, org: Organization, id: string, body: object) {
    const response = await client.patch(`/orgs/${org.id}/reservations/${id}`, body);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as Reservation;
  }

  it('opens a critical double booking and resolves it when a stay is cancelled', async () => {
    const { owner, org, property } = await workspace();
    const direct = await reserve(owner.client, org, property, {
      checkIn: '2027-05-10',
      checkOut: '2027-05-14',
    });
    const airbnb = await reserve(owner.client, org, property, {
      channel: 'airbnb',
      checkIn: '2027-05-12',
      checkOut: '2027-05-16',
    });

    // The create response already reflects the new conflict.
    expect(airbnb.openConflictIds).toHaveLength(1);
    const [conflict] = (await conflicts(owner.client, org)).items;
    expect(conflict).toEqual({
      id: airbnb.openConflictIds[0],
      propertyId: property.id,
      type: 'double_booking',
      severity: 'critical',
      status: 'open',
      reservationIds: [direct.id, airbnb.id],
      channels: ['direct', 'airbnb'],
      overlapStart: '2027-05-12',
      overlapEnd: '2027-05-14',
      nights: 2,
      detectedAt: expect.any(String),
      resolvedAt: null,
    });
    const directNow = await owner.client.get(`/orgs/${org.id}/reservations/${direct.id}`);
    expect((directNow.body as Reservation).openConflictIds).toEqual([conflict!.id]);

    const [alert] = await alertFor(owner.client, org, conflict!.id);
    expect(alert).toMatchObject({
      type: 'double_booking',
      severity: 'critical',
      status: 'open',
      title: 'Double booking at Canal House',
      propertyId: property.id,
    });
    expect(alert!.message).toMatch(
      /^Direct and Airbnb reservations overlap on 12–14 May \(2 nights\)\./,
    );
    expect(t.mailbox.last(owner.email, 'Double booking at Canal House').text).toContain(
      'Direct and Airbnb reservations overlap',
    );
    expect(await activityTypes(owner.client, org)).toContain('conflict.detected');

    await owner.client.post(`/orgs/${org.id}/reservations/${airbnb.id}/cancel`);
    const [resolved] = (await conflicts(owner.client, org)).items;
    expect(resolved).toMatchObject({ id: conflict!.id, status: 'resolved' });
    expect(resolved!.resolvedAt).not.toBeNull();
    expect((await alertFor(owner.client, org, conflict!.id))[0]?.status).toBe('resolved');
    const directAfter = await owner.client.get(`/orgs/${org.id}/reservations/${direct.id}`);
    expect((directAfter.body as Reservation).openConflictIds).toEqual([]);
    expect(await activityTypes(owner.client, org)).toContain('conflict.resolved');
  });

  it('warns about stays overlapping blocks, and keeps dismissals while the overlap lasts', async () => {
    const { owner, org, property } = await workspace();
    const stay = await reserve(owner.client, org, property, {
      checkIn: '2027-06-01',
      checkOut: '2027-06-05',
    });
    const block = await reserve(owner.client, org, property, {
      kind: 'block',
      blockReason: 'maintenance',
      checkIn: '2027-06-04',
      checkOut: '2027-06-08',
    });
    const [conflict] = (await conflicts(owner.client, org)).items;
    expect(conflict).toMatchObject({
      type: 'reservation_overlaps_block',
      severity: 'warning',
      overlapStart: '2027-06-04',
      overlapEnd: '2027-06-05',
      nights: 1,
    });
    const [alert] = await alertFor(owner.client, org, conflict!.id);
    expect(alert).toMatchObject({
      severity: 'warning',
      title: 'Booking overlaps a block at Canal House',
    });
    expect(alert!.message).toMatch(/^Direct reservation overlaps a manual block on 4–5 Jun/);
    expect(t.mailbox.messages.some((m) => m.subject.includes('overlaps a block'))).toBe(false);

    const dismissUrl = `/orgs/${org.id}/conflicts/${conflict!.id}/dismiss`;
    const dismissed = await owner.client.post(dismissUrl);
    expect(dismissed.status).toBe(200);
    expect(dismissed.body).toMatchObject({ id: conflict!.id, status: 'dismissed' });
    expect((await alertFor(owner.client, org, conflict!.id))[0]?.status).toBe('resolved');
    expect((await owner.client.post(dismissUrl)).body).toMatchObject({ status: 'dismissed' });
    expect(await activityTypes(owner.client, org)).toContain('conflict.resolved');

    // Still overlapping after further changes: stays dismissed.
    await patch(owner.client, org, block.id, { checkOut: '2027-06-09' });
    await reserve(owner.client, org, property, { checkIn: '2027-07-01', checkOut: '2027-07-03' });
    expect((await conflicts(owner.client, org)).items).toMatchObject([
      { id: conflict!.id, status: 'dismissed' },
    ]);
    expect(
      ((await owner.client.get(`/orgs/${org.id}/reservations/${stay.id}`)).body as Reservation)
        .openConflictIds,
    ).toEqual([]);

    // The overlap ends: the dismissal ends with it.
    await patch(owner.client, org, block.id, { checkIn: '2027-06-05' });
    expect((await conflicts(owner.client, org)).items).toMatchObject([
      { id: conflict!.id, status: 'resolved' },
    ]);
    expect((await owner.client.post(dismissUrl)).status).toBe(409);

    // It comes back: the same conflict reopens and alerts again.
    await patch(owner.client, org, block.id, { checkIn: '2027-06-03' });
    const [reopened] = (await conflicts(owner.client, org)).items;
    expect(reopened).toMatchObject({
      id: conflict!.id,
      status: 'open',
      resolvedAt: null,
      overlapStart: '2027-06-03',
      overlapEnd: '2027-06-05',
      nights: 2,
    });
    const alerts = await alertFor(owner.client, org, conflict!.id);
    expect(alerts.map((a) => a.status).sort()).toEqual(['open', 'resolved']);
  });

  it('ignores platforms echoing our export feed, but not without a feed', async () => {
    const { owner, org, property } = await workspace();
    const now = new Date();
    const { insertedId: feedId } = await t.connection.collection('export_feeds').insertOne({
      organizationId: new Types.ObjectId(org.id),
      propertyId: new Types.ObjectId(property.id),
      destination: 'airbnb',
      includeBlocks: true,
      tokenHash: 'hash',
      tokenEncrypted: 'encrypted',
      lastAccessedAt: null,
      accessCount: 0,
      isDemo: false,
      createdAt: now,
      updatedAt: now,
    });
    await reserve(owner.client, org, property, { checkIn: '2027-08-10', checkOut: '2027-08-14' });
    await insertAirbnbBlock(org, property, '2027-08-10', '2027-08-14');

    await syncFinished(org, property);
    expect((await conflicts(owner.client, org)).total).toBe(0);

    await t.connection.collection('export_feeds').deleteOne({ _id: feedId });
    await syncFinished(org, property);
    expect((await conflicts(owner.client, org)).items).toMatchObject([
      {
        type: 'reservation_overlaps_block',
        channels: expect.arrayContaining(['airbnb', 'direct']),
      },
    ]);
  });

  it('escalates to a critical alert when an imported block turns into a booking', async () => {
    const { owner, org, property } = await workspace();
    await reserve(owner.client, org, property, { checkIn: '2027-08-20', checkOut: '2027-08-24' });
    const blockId = await insertAirbnbBlock(org, property, '2027-08-22', '2027-08-25');
    await syncFinished(org, property);
    const [warning] = (await conflicts(owner.client, org)).items;
    expect(warning).toMatchObject({ type: 'reservation_overlaps_block', severity: 'warning' });

    // The next sync reads the same event as "Reserved".
    await t.connection
      .collection('reservations')
      .updateOne({ _id: blockId }, { $set: { kind: 'reservation', blockReason: null } });
    await syncFinished(org, property);
    const [critical] = (await conflicts(owner.client, org)).items;
    expect(critical).toMatchObject({
      id: warning!.id,
      type: 'double_booking',
      severity: 'critical',
      status: 'open',
    });
    const alerts = await alertFor(owner.client, org, warning!.id);
    expect(alerts.map((a) => [a.status, a.severity]).sort()).toEqual([
      ['open', 'critical'],
      ['resolved', 'warning'],
    ]);
    expect(t.mailbox.last(owner.email, 'Double booking at Canal House').text).toContain(
      'Direct and Airbnb reservations overlap on 22–24 Aug',
    );
  });

  it('resolves conflicts of archived properties and restores them with the property', async () => {
    const { owner, org, property } = await workspace();
    await reserve(owner.client, org, property, { checkIn: '2027-09-01', checkOut: '2027-09-04' });
    await reserve(owner.client, org, property, {
      channel: 'vrbo',
      checkIn: '2027-09-02',
      checkOut: '2027-09-03',
    });
    const [conflict] = (await conflicts(owner.client, org)).items;
    expect(conflict?.status).toBe('open');

    await owner.client.post(`/orgs/${org.id}/properties/${property.id}/archive`);
    expect((await conflicts(owner.client, org)).items[0]?.status).toBe('resolved');
    expect((await alertFor(owner.client, org, conflict!.id))[0]?.status).toBe('resolved');

    await owner.client.post(`/orgs/${org.id}/properties/${property.id}/restore`);
    expect((await conflicts(owner.client, org)).items[0]).toMatchObject({
      id: conflict!.id,
      status: 'open',
    });
  });

  it('lists open conflicts first, newest first, with filters and pagination', async () => {
    const { owner, org, property } = await workspace();
    const beach = await createProperty(owner.client, org, 'Beach Hut');
    const overlap = async (target: Property, checkIn: string, checkOut: string) => {
      await reserve(owner.client, org, target, { checkIn, checkOut });
      const second = await reserve(owner.client, org, target, {
        channel: 'booking_com',
        checkIn,
        checkOut,
      });
      return second.openConflictIds[0]!;
    };
    const first = await overlap(property, '2027-10-01', '2027-10-03');
    const second = await overlap(beach, '2027-10-05', '2027-10-07');
    const third = await overlap(property, '2027-10-10', '2027-10-12');
    await owner.client.post(`/orgs/${org.id}/conflicts/${third}/dismiss`);

    const ids = async (query = '') =>
      (await conflicts(owner.client, org, query)).items.map((c) => c.id);
    expect(await ids()).toEqual([second, first, third]);
    expect(await ids('?status=dismissed')).toEqual([third]);
    expect(await ids('?status=open')).toEqual([second, first]);
    expect(await ids(`?propertyId=${beach.id}`)).toEqual([second]);
    const page = await conflicts(owner.client, org, '?pageSize=1&page=2');
    expect(page).toMatchObject({ total: 3, page: 2, pageSize: 1 });
    expect(page.items.map((c) => c.id)).toEqual([first]);
    for (const query of ['?status=closed', '?propertyId=nope', '?pageSize=0']) {
      expect((await owner.client.get(`/orgs/${org.id}/conflicts${query}`)).status, query).toBe(422);
    }
  });

  it('never opens conflicts, alerts or emails for overlaps that are over', async () => {
    const { owner, org, property } = await workspace('Late Records');
    const day = (offset: number) => addDays(todayIn('Europe/Amsterdam', t.clock.now()), offset);
    // Entered after the fact: two stays that overlapped last week.
    await reserve(owner.client, org, property, { checkIn: day(-10), checkOut: day(-5) });
    const late = await reserve(owner.client, org, property, {
      channel: 'airbnb',
      checkIn: day(-7),
      checkOut: day(0),
    });
    expect(late.openConflictIds).toEqual([]);
    // An overlap whose last night was yesterday is over too.
    await reserve(owner.client, org, property, {
      channel: 'vrbo',
      checkIn: day(-2),
      checkOut: day(1),
    });
    expect((await conflicts(owner.client, org)).items).toEqual([]);
    const alerts = await owner.client.get(`/orgs/${org.id}/alerts?pageSize=100`);
    expect((alerts.body as Paginated<Alert>).items).toEqual([]);
    expect(t.mailbox.messages.filter((m) => m.subject.includes('Late Records'))).toEqual([]);
    expect(await activityTypes(owner.client, org)).not.toContain('conflict.detected');

    // An overlap that includes tonight is still a conflict, nights already past included.
    const tonight = await reserve(owner.client, org, property, {
      channel: 'booking_com',
      checkIn: day(-1),
      checkOut: day(2),
    });
    expect(tonight.openConflictIds).toHaveLength(1);
    expect((await conflicts(owner.client, org)).items).toMatchObject([
      { status: 'open', overlapStart: day(-1), overlapEnd: day(1), nights: 2 },
    ]);
  });

  it('resolves conflicts quietly once their overlap is over', async () => {
    const { owner, org, property } = await workspace('Short Overlap');
    const day = (offset: number) => addDays(todayIn('Europe/Amsterdam', t.clock.now()), offset);
    await reserve(owner.client, org, property, { checkIn: day(1), checkOut: day(4) });
    const airbnb = await reserve(owner.client, org, property, {
      channel: 'airbnb',
      checkIn: day(2),
      checkOut: day(5),
    });
    const conflictId = airbnb.openConflictIds[0]!;
    expect(await alertFor(owner.client, org, conflictId)).toMatchObject([{ status: 'open' }]);
    const sweeper = t.app.get(ConflictSweeper);

    // Nothing ends while the overlap lasts.
    await sweeper.sweep();
    expect((await conflicts(owner.client, org)).items).toMatchObject([
      { id: conflictId, status: 'open' },
    ]);

    // Four days later the overlap (nights 2 and 3) is over; nothing in the calendar changed.
    const fourDays = 4 * 24 * 60 * 60_000;
    t.clock.advance(fourDays);
    try {
      expect(await sweeper.sweep()).toBeGreaterThanOrEqual(1);
      const [resolved] = (await conflicts(owner.client, org)).items;
      expect(resolved).toMatchObject({ id: conflictId, status: 'resolved' });
      expect(resolved?.resolvedAt).not.toBeNull();
      expect(await alertFor(owner.client, org, conflictId)).toMatchObject([{ status: 'resolved' }]);
      // Not news: the trail only shows the detection.
      const types = await activityTypes(owner.client, org);
      expect(types).toContain('conflict.detected');
      expect(types).not.toContain('conflict.resolved');

      // Later changes leave it alone, and it is never reopened.
      await syncFinished(org, property);
      expect((await conflicts(owner.client, org)).items).toMatchObject([
        { id: conflictId, status: 'resolved' },
      ]);
    } finally {
      t.clock.advance(-fourDays);
    }
  });

  it('hides other tenants’ conflicts (404) and lets viewers only read', async () => {
    const { owner, org, property } = await workspace();
    await reserve(owner.client, org, property, { checkIn: '2027-11-01', checkOut: '2027-11-03' });
    const second = await reserve(owner.client, org, property, {
      channel: 'airbnb',
      checkIn: '2027-11-02',
      checkOut: '2027-11-04',
    });
    const conflictId = second.openConflictIds[0]!;
    const intruder = await workspace('Other Homes');

    expect((await intruder.owner.client.get(`/orgs/${org.id}/conflicts`)).status).toBe(404);
    expect(
      (await intruder.owner.client.post(`/orgs/${org.id}/conflicts/${conflictId}/dismiss`)).status,
    ).toBe(404);
    expect(
      (await intruder.owner.client.post(`/orgs/${intruder.org.id}/conflicts/${conflictId}/dismiss`))
        .status,
    ).toBe(404);
    expect(
      (await intruder.owner.client.post(`/orgs/${intruder.org.id}/conflicts/zzz/dismiss`)).status,
    ).toBe(404);
    expect((await conflicts(intruder.owner.client, intruder.org)).total).toBe(0);

    const viewer = await addMember(t, owner.client, org.id, 'viewer');
    expect((await conflicts(viewer.client, org)).total).toBe(1);
    expect(
      (await viewer.client.post(`/orgs/${org.id}/conflicts/${conflictId}/dismiss`)).status,
    ).toBe(403);
    expect((await conflicts(owner.client, org)).items[0]?.status).toBe('open');
  });
});
