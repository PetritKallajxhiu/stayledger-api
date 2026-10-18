import {
  type ActivityEvent,
  type FieldError,
  MAX_STAY_NIGHTS,
  addDays,
  type Organization,
  type Paginated,
  type Property,
  type Reservation,
} from '@stayledger/contracts';
import { Types } from 'mongoose';
import { addMember, createOrganization, signUpVerified } from './support/factories.js';
import { createTestApp, type TestApp, type TestClient } from './support/test-app.js';

describe('Reservations', () => {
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
    body: Record<string, unknown>,
  ): Promise<Reservation> {
    const response = await client.post(`/orgs/${org.id}/reservations`, {
      kind: 'reservation',
      channel: 'direct',
      ...body,
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as Reservation;
  }

  /** An entry as the calendar sync would have imported it. */
  async function insertImported(
    org: Organization,
    property: Property,
    entry: { checkIn: string; checkOut: string; channel?: string; kind?: string },
  ): Promise<string> {
    const now = new Date();
    const { insertedId } = await t.connection.collection('reservations').insertOne({
      organizationId: new Types.ObjectId(org.id),
      propertyId: new Types.ObjectId(property.id),
      kind: entry.kind ?? 'reservation',
      status: 'confirmed',
      source: 'ical',
      channel: entry.channel ?? 'airbnb',
      checkIn: entry.checkIn,
      checkOut: entry.checkOut,
      nights: 1,
      guestName: null,
      guestCount: null,
      externalRef: 'HMABCDEF',
      feedSummary: 'Reserved',
      notes: null,
      blockReason: null,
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
    return insertedId.toHexString();
  }

  async function list(client: TestClient, org: Organization, query = '') {
    const response = await client.get(`/orgs/${org.id}/reservations${query}`);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as Paginated<Reservation>;
  }

  async function latestActivity(client: TestClient, org: Organization) {
    const response = await client.get(`/orgs/${org.id}/activity`);
    return (response.body as Paginated<ActivityEvent>).items[0];
  }

  function fieldsOf(body: { errors?: FieldError[] }): string[] {
    return [...new Set((body.errors ?? []).map((error) => error.field))].sort();
  }

  it('records manual reservations and blocks', async () => {
    const { owner, org, property } = await workspace();
    const created = await owner.client.post(`/orgs/${org.id}/reservations`, {
      propertyId: property.id,
      kind: 'reservation',
      channel: 'direct',
      checkIn: '2027-03-10',
      checkOut: '2027-03-14',
      guestName: '  Ana Silva ',
      guestCount: 2,
      externalRef: 'D-1001',
      notes: 'Late check-in',
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      propertyId: property.id,
      kind: 'reservation',
      status: 'confirmed',
      source: 'manual',
      channel: 'direct',
      checkIn: '2027-03-10',
      checkOut: '2027-03-14',
      nights: 4,
      guestName: 'Ana Silva',
      guestCount: 2,
      externalRef: 'D-1001',
      feedSummary: null,
      notes: 'Late check-in',
      blockReason: null,
      connectionId: null,
      cancelledAt: null,
      cancellationReason: null,
      firstSeenAt: null,
      lastSeenAt: null,
      openConflictIds: [],
    });

    const block = await reserve(owner.client, org, {
      propertyId: property.id,
      kind: 'block',
      channel: 'airbnb',
      status: 'tentative',
      checkIn: '2027-03-20',
      checkOut: '2027-03-22',
    });
    expect(block).toMatchObject({ kind: 'block', channel: null, blockReason: 'other' });
    expect(block.status).toBe('tentative');

    const fetched = await owner.client.get(`/orgs/${org.id}/reservations/${block.id}`);
    expect(fetched.body).toEqual(block);
    expect(await latestActivity(owner.client, org)).toMatchObject({
      type: 'reservation.created',
      summary: 'Block at Canal House added (20–22 Mar)',
      propertyId: property.id,
      entity: { type: 'reservation', id: block.id },
    });
  });

  it('validates manual entries', async () => {
    const { owner, org, property } = await workspace();
    const other = await workspace('Elsewhere');
    const post = (body: Record<string, unknown>) =>
      owner.client.post(`/orgs/${org.id}/reservations`, {
        propertyId: property.id,
        kind: 'reservation',
        channel: 'direct',
        checkIn: '2027-03-10',
        checkOut: '2027-03-14',
        ...body,
      });
    const cases: [Record<string, unknown>, string[]][] = [
      [{ checkOut: '2027-03-10' }, ['checkOut']],
      [{ checkOut: addDays('2027-03-10', MAX_STAY_NIGHTS + 1) }, ['checkOut']],
      [{ checkIn: '2027-02-30' }, ['checkIn']],
      [{ channel: undefined }, ['channel']],
      [{ channel: 'myspace' }, ['channel']],
      [{ status: 'cancelled' }, ['status']],
      [{ kind: 'hold' }, ['kind']],
      [{ guestCount: 0 }, ['guestCount']],
      [{ propertyId: 'not-an-id' }, ['propertyId']],
      [{ propertyId: other.property.id }, ['propertyId']],
      [{ source: 'ical' }, ['source']],
    ];
    for (const [body, fields] of cases) {
      const response = await post(body);
      expect(response.status, JSON.stringify(body)).toBe(422);
      expect(fieldsOf(response.body), JSON.stringify(body)).toEqual(fields);
    }

    expect((await post({ checkOut: addDays('2027-03-10', MAX_STAY_NIGHTS) })).status).toBe(201);

    await owner.client.post(`/orgs/${org.id}/properties/${property.id}/archive`);
    const archived = await post({});
    expect(archived.status).toBe(422);
    expect(archived.body.errors).toEqual([
      { field: 'propertyId', message: 'This property is archived. Restore it first.' },
    ]);
  });

  it('lists with filters, overlap range, search, sorting and pagination', async () => {
    const { owner, org, property } = await workspace();
    const second = await createProperty(owner.client, org, 'Beach Hut');
    const p = property.id;
    const r1 = await reserve(owner.client, org, {
      propertyId: p,
      checkIn: '2027-01-05',
      checkOut: '2027-01-08',
      guestName: 'Ana Silva',
      externalRef: 'HM-ABC',
    });
    const r4 = await reserve(owner.client, org, {
      propertyId: second.id,
      checkIn: '2027-01-06',
      checkOut: '2027-01-07',
    });
    const r2 = await reserve(owner.client, org, {
      propertyId: p,
      channel: 'airbnb',
      checkIn: '2027-01-10',
      checkOut: '2027-01-12',
      notes: 'VIP guest',
    });
    const b1 = await reserve(owner.client, org, {
      propertyId: p,
      kind: 'block',
      blockReason: 'owner_stay',
      checkIn: '2027-01-20',
      checkOut: '2027-01-25',
    });
    const r3 = await reserve(owner.client, org, {
      propertyId: p,
      channel: 'vrbo',
      status: 'tentative',
      checkIn: '2027-02-01',
      checkOut: '2027-02-03',
    });
    await owner.client.post(`/orgs/${org.id}/reservations/${r3.id}/cancel`);
    const i1 = await insertImported(org, property, {
      checkIn: '2027-03-01',
      checkOut: '2027-03-05',
    });

    const ids = async (query = '') => (await list(owner.client, org, query)).items.map((r) => r.id);
    expect(await ids()).toEqual([r1.id, r4.id, r2.id, b1.id, r3.id, i1]);
    expect(await ids('?sort=-checkIn')).toEqual([i1, r3.id, b1.id, r2.id, r4.id, r1.id]);
    expect(await ids('?sort=createdAt')).toEqual([r1.id, r4.id, r2.id, b1.id, r3.id, i1]);
    expect(await ids(`?propertyId=${second.id}`)).toEqual([r4.id]);
    expect(await ids('?status=cancelled')).toEqual([r3.id]);
    expect(await ids('?kind=block')).toEqual([b1.id]);
    expect(await ids('?source=ical')).toEqual([i1]);
    expect(await ids('?channel=airbnb')).toEqual([r2.id, i1]);
    expect(await ids('?from=2027-01-08&to=2027-01-20')).toEqual([r2.id]);
    expect(await ids('?from=2027-01-07')).toEqual([r1.id, r2.id, b1.id, r3.id, i1]);
    expect(await ids('?to=2027-01-06')).toEqual([r1.id]);
    expect(await ids('?search=ana')).toEqual([r1.id]);
    expect(await ids('?search=hm-abc')).toEqual([r1.id]);
    expect(await ids('?search=vip')).toEqual([r2.id]);
    expect(await ids('?search=.*')).toEqual([]);

    const page = await list(owner.client, org, '?pageSize=2&page=2');
    expect(page).toMatchObject({ total: 6, page: 2, pageSize: 2 });
    expect(page.items.map((r) => r.id)).toEqual([r2.id, b1.id]);

    for (const query of [
      '?from=2027-01-10&to=2027-01-10',
      '?from=2027-13-01',
      '?sort=price',
      '?propertyId=abc',
      '?channel=myspace',
    ]) {
      expect((await owner.client.get(`/orgs/${org.id}/reservations${query}`)).status, query).toBe(
        422,
      );
    }
  });

  it('edits manual entries', async () => {
    const { owner, org, property } = await workspace();
    const reservation = await reserve(owner.client, org, {
      propertyId: property.id,
      checkIn: '2027-04-05',
      checkOut: '2027-04-08',
      guestName: 'Ana',
    });
    const url = `/orgs/${org.id}/reservations/${reservation.id}`;

    const updated = await owner.client.patch(url, {
      checkOut: '2027-04-09',
      guestName: null,
      channel: 'booking_com',
      status: 'tentative',
    });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({
      checkIn: '2027-04-05',
      checkOut: '2027-04-09',
      nights: 4,
      guestName: null,
      channel: 'booking_com',
      status: 'tentative',
    });
    expect(await latestActivity(owner.client, org)).toMatchObject({
      type: 'reservation.updated',
      summary: 'Booking.com reservation at Canal House updated (5–9 Apr)',
    });

    const invalid: [Record<string, unknown>, string][] = [
      [{ checkIn: '2027-04-09' }, 'checkOut'],
      [{ status: 'cancelled' }, 'status'],
      [{ checkIn: null }, 'checkIn'],
      [{ channel: null }, 'channel'],
      [{ propertyId: property.id }, 'propertyId'],
      [{ kind: 'house' }, 'kind'],
      [{ kind: null }, 'kind'],
    ];
    for (const [body, field] of invalid) {
      const response = await owner.client.patch(url, body);
      expect(response.status, JSON.stringify(body)).toBe(422);
      expect(fieldsOf(response.body), JSON.stringify(body)).toEqual([field]);
    }

    await owner.client.post(`${url}/cancel`);
    const notes = await owner.client.patch(url, { notes: 'Refunded in full' });
    expect(notes.status).toBe(200);
    expect(notes.body).toMatchObject({ status: 'cancelled', notes: 'Refunded in full' });
    const reopen = await owner.client.patch(url, { status: 'confirmed' });
    expect(reopen.status).toBe(422);
    expect(fieldsOf(reopen.body)).toEqual(['status']);
  });

  it('switches manual entries between reservations and blocks', async () => {
    const { owner, org, property } = await workspace();
    await reserve(owner.client, org, {
      propertyId: property.id,
      checkIn: '2027-04-10',
      checkOut: '2027-04-14',
    });
    const vrbo = await reserve(owner.client, org, {
      propertyId: property.id,
      channel: 'vrbo',
      checkIn: '2027-04-12',
      checkOut: '2027-04-16',
      guestName: 'Ben',
    });
    const conflicts = async () =>
      (await owner.client.get(`/orgs/${org.id}/conflicts`)).body.items as {
        type: string;
        status: string;
      }[];
    expect((await conflicts()).map((c) => [c.type, c.status])).toEqual([
      ['double_booking', 'open'],
    ]);
    const url = `/orgs/${org.id}/reservations/${vrbo.id}`;

    const block = await owner.client.patch(url, { kind: 'block' });
    expect(block.status, JSON.stringify(block.body)).toBe(200);
    expect(block.body).toMatchObject({
      kind: 'block',
      channel: null,
      blockReason: 'other',
      classifiedByMember: false,
    });
    expect(await latestActivity(owner.client, org)).toMatchObject({
      type: 'reservation.updated',
      summary: 'Block at Canal House updated (12–16 Apr)',
    });
    // Conflicts follow at once: a booking overlapping a block is only a warning.
    expect((await conflicts()).map((c) => [c.type, c.status])).toEqual([
      ['reservation_overlaps_block', 'open'],
    ]);

    const noChannel = await owner.client.patch(url, { kind: 'reservation' });
    expect(noChannel.status).toBe(422);
    expect(fieldsOf(noChannel.body)).toEqual(['channel']);

    const back = await owner.client.patch(url, { kind: 'reservation', channel: 'vrbo' });
    expect(back.status).toBe(200);
    expect(back.body).toMatchObject({ kind: 'reservation', channel: 'vrbo', blockReason: null });
    expect((await conflicts()).map((c) => [c.type, c.status])).toEqual([
      ['double_booking', 'open'],
    ]);
  });

  it('only lets members enrich imported entries', async () => {
    const { owner, org, property } = await workspace();
    const id = await insertImported(org, property, {
      checkIn: '2027-05-01',
      checkOut: '2027-05-04',
    });
    const url = `/orgs/${org.id}/reservations/${id}`;

    const enriched = await owner.client.patch(url, {
      guestName: 'Chloé Martin',
      guestCount: 3,
      notes: 'Arrives by train',
    });
    expect(enriched.status).toBe(200);
    expect(enriched.body).toMatchObject({
      source: 'ical',
      guestName: 'Chloé Martin',
      guestCount: 3,
      notes: 'Arrives by train',
    });

    expect(enriched.body.classifiedByMember).toBe(false);

    const locked = await owner.client.patch(url, { checkIn: '2027-05-02', status: 'tentative' });
    expect(locked.status).toBe(422);
    expect(locked.body.errors).toEqual(
      ['checkIn', 'status'].map((field) => ({
        field,
        message: 'Imported from Airbnb; change it on the platform.',
      })),
    );

    // Airbnb tells bookings from blocks in its feed, so members cannot reclassify them.
    const reclassify = await owner.client.patch(url, { kind: 'block' });
    expect(reclassify.status).toBe(422);
    expect(reclassify.body.errors).toEqual([
      {
        field: 'kind',
        message: 'Airbnb marks bookings and blocks itself, so this cannot be changed.',
      },
    ]);

    const cancel = await owner.client.post(`${url}/cancel`);
    expect(cancel.status).toBe(409);
    expect(cancel.body.code).toBe('conflict');
    expect(cancel.body.detail).toContain('imported from Airbnb');
    expect((await owner.client.delete(url)).status).toBe(409);

    const unchanged = (await owner.client.get(url)).body as Reservation;
    expect(unchanged).toMatchObject({ checkIn: '2027-05-01', status: 'confirmed' });
  });

  it('cancels and deletes manual entries', async () => {
    const { owner, org, property } = await workspace();
    const stay = await reserve(owner.client, org, {
      propertyId: property.id,
      channel: 'airbnb',
      checkIn: '2027-06-12',
      checkOut: '2027-06-14',
    });
    const cancelled = await owner.client.post(`/orgs/${org.id}/reservations/${stay.id}/cancel`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body).toMatchObject({ status: 'cancelled', cancellationReason: 'manual' });
    expect((cancelled.body as Reservation).cancelledAt).not.toBeNull();
    expect(await latestActivity(owner.client, org)).toMatchObject({
      type: 'reservation.cancelled',
      summary: 'Airbnb reservation at Canal House cancelled (12–14 Jun)',
    });

    const again = await owner.client.post(`/orgs/${org.id}/reservations/${stay.id}/cancel`);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(cancelled.body);

    const mistake = await reserve(owner.client, org, {
      propertyId: property.id,
      checkIn: '2027-06-20',
      checkOut: '2027-06-21',
    });
    const url = `/orgs/${org.id}/reservations/${mistake.id}`;
    expect((await owner.client.delete(url)).status).toBe(204);
    expect((await owner.client.get(url)).status).toBe(404);
    expect((await owner.client.delete(url)).status).toBe(404);
    expect(await latestActivity(owner.client, org)).toMatchObject({
      type: 'reservation.cancelled',
      summary: 'Direct reservation at Canal House deleted (20–21 Jun)',
    });
  });

  it('hides other tenants’ reservations (404)', async () => {
    const { owner, org, property } = await workspace();
    const stay = await reserve(owner.client, org, {
      propertyId: property.id,
      checkIn: '2027-07-01',
      checkOut: '2027-07-03',
    });
    const intruder = await workspace('Other Homes');

    expect((await intruder.owner.client.get(`/orgs/${org.id}/reservations`)).status).toBe(404);
    expect(
      (
        await intruder.owner.client.post(`/orgs/${org.id}/reservations`, {
          propertyId: property.id,
          kind: 'block',
          checkIn: '2027-07-01',
          checkOut: '2027-07-02',
        })
      ).status,
    ).toBe(404);

    const own = `/orgs/${intruder.org.id}/reservations/${stay.id}`;
    expect((await intruder.owner.client.get(own)).status).toBe(404);
    expect((await intruder.owner.client.patch(own, { notes: 'mine' })).status).toBe(404);
    expect((await intruder.owner.client.post(`${own}/cancel`)).status).toBe(404);
    expect((await intruder.owner.client.delete(own)).status).toBe(404);
    expect(
      (await intruder.owner.client.get(`/orgs/${intruder.org.id}/reservations/123`)).status,
    ).toBe(404);
    expect((await list(intruder.owner.client, intruder.org)).total).toBe(0);

    const unchanged = (await owner.client.get(`/orgs/${org.id}/reservations/${stay.id}`))
      .body as Reservation;
    expect(unchanged).toMatchObject({ status: 'confirmed', notes: null });
  });

  it('lets viewers read but not change reservations', async () => {
    const { owner, org, property } = await workspace();
    const stay = await reserve(owner.client, org, {
      propertyId: property.id,
      checkIn: '2027-08-01',
      checkOut: '2027-08-03',
    });
    const viewer = await addMember(t, owner.client, org.id, 'viewer');
    const base = `/orgs/${org.id}/reservations`;

    expect((await viewer.client.get(base)).status).toBe(200);
    expect((await viewer.client.get(`${base}/${stay.id}`)).status).toBe(200);
    expect(
      (
        await viewer.client.post(base, {
          propertyId: property.id,
          kind: 'block',
          checkIn: '2027-08-05',
          checkOut: '2027-08-06',
        })
      ).status,
    ).toBe(403);
    expect((await viewer.client.patch(`${base}/${stay.id}`, { notes: 'x' })).status).toBe(403);
    expect((await viewer.client.post(`${base}/${stay.id}/cancel`)).status).toBe(403);
    expect((await viewer.client.delete(`${base}/${stay.id}`)).status).toBe(403);
  });
});
