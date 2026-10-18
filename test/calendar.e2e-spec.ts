import {
  addDays,
  CALENDAR_MAX_DAYS,
  type CalendarResponse,
  type Organization,
  type Property,
  type Reservation,
} from '@stayledger/contracts';
import { addMember, createOrganization, signUpVerified } from './support/factories.js';
import { createTestApp, type TestApp, type TestClient } from './support/test-app.js';

describe('Calendar', () => {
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
    return { owner, org };
  }

  async function createProperty(
    client: TestClient,
    org: Organization,
    name: string,
    nickname: string | null = null,
  ) {
    const response = await client.post(`/orgs/${org.id}/properties`, {
      name,
      nickname,
      address: { city: 'Lisbon', country: 'PT' },
      timezone: 'Europe/Lisbon',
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

  async function calendar(client: TestClient, org: Organization, query: string) {
    const response = await client.get(`/orgs/${org.id}/calendar${query}`);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as CalendarResponse;
  }

  it('returns active properties, their stays and open conflicts in the window', async () => {
    const { owner, org } = await workspace();
    const zeta = await createProperty(owner.client, org, 'Zeta Flat', 'ZF');
    const alpha = await createProperty(owner.client, org, 'alpha Loft');
    const mid = await createProperty(owner.client, org, 'Mid House');

    const startsBefore = await reserve(owner.client, org, alpha, {
      checkIn: '2027-09-28',
      checkOut: '2027-10-02',
    });
    const inside = await reserve(owner.client, org, alpha, {
      channel: 'airbnb',
      status: 'tentative',
      checkIn: '2027-10-05',
      checkOut: '2027-10-07',
    });
    const cancelled = await reserve(owner.client, org, alpha, {
      checkIn: '2027-10-10',
      checkOut: '2027-10-12',
    });
    await owner.client.post(`/orgs/${org.id}/reservations/${cancelled.id}/cancel`);
    await reserve(owner.client, org, alpha, { checkIn: '2027-11-20', checkOut: '2027-11-22' });
    const block = await reserve(owner.client, org, zeta, {
      kind: 'block',
      checkIn: '2027-10-01',
      checkOut: '2027-10-03',
    });
    const direct = await reserve(owner.client, org, zeta, {
      checkIn: '2027-10-10',
      checkOut: '2027-10-14',
    });
    const booking = await reserve(owner.client, org, zeta, {
      channel: 'booking_com',
      checkIn: '2027-10-12',
      checkOut: '2027-10-15',
    });
    // Conflict outside the window.
    await reserve(owner.client, org, zeta, { checkIn: '2027-12-01', checkOut: '2027-12-03' });
    await reserve(owner.client, org, zeta, {
      channel: 'vrbo',
      checkIn: '2027-12-02',
      checkOut: '2027-12-04',
    });
    await reserve(owner.client, org, mid, { checkIn: '2027-10-03', checkOut: '2027-10-04' });
    await owner.client.post(`/orgs/${org.id}/properties/${mid.id}/archive`);

    const view = await calendar(owner.client, org, '?from=2027-10-01&to=2027-11-01');
    expect(view.from).toBe('2027-10-01');
    expect(view.to).toBe('2027-11-01');
    expect(view.properties).toEqual([
      {
        id: alpha.id,
        name: 'alpha Loft',
        nickname: null,
        color: alpha.color,
        timezone: 'Europe/Lisbon',
      },
      {
        id: zeta.id,
        name: 'Zeta Flat',
        nickname: 'ZF',
        color: zeta.color,
        timezone: 'Europe/Lisbon',
      },
    ]);
    expect(view.entries.map((entry) => entry.id).sort()).toEqual(
      [startsBefore.id, inside.id, block.id, direct.id, booking.id].sort(),
    );
    const bookingEntry = view.entries.find((entry) => entry.id === booking.id);
    expect(bookingEntry?.openConflictIds).toHaveLength(1);
    expect(view.conflicts).toHaveLength(1);
    expect(view.conflicts[0]).toMatchObject({
      id: bookingEntry?.openConflictIds[0],
      propertyId: zeta.id,
      overlapStart: '2027-10-12',
      overlapEnd: '2027-10-14',
    });

    const onlyZeta = await calendar(
      owner.client,
      org,
      `?from=2027-10-01&to=2027-11-01&propertyIds=${zeta.id},${mid.id}`,
    );
    expect(onlyZeta.properties.map((p) => p.id)).toEqual([zeta.id]);
    expect(onlyZeta.entries.map((entry) => entry.id).sort()).toEqual(
      [block.id, direct.id, booking.id].sort(),
    );
    expect(onlyZeta.conflicts).toHaveLength(1);
  });

  it('validates the window and the property filter', async () => {
    const { owner, org } = await workspace();
    const property = await createProperty(owner.client, org, 'Home');
    const other = await workspace('Elsewhere');
    const foreign = await createProperty(other.owner.client, other.org, 'Not yours');
    const from = '2027-01-01';

    const longest = await owner.client.get(
      `/orgs/${org.id}/calendar?from=${from}&to=${addDays(from, CALENDAR_MAX_DAYS)}`,
    );
    expect(longest.status).toBe(200);

    const invalid: [string, string][] = [
      [`?from=${from}&to=${addDays(from, CALENDAR_MAX_DAYS + 1)}`, 'to'],
      [`?from=${from}&to=${from}`, 'to'],
      [`?from=${from}&to=2026-12-31`, 'to'],
      [`?from=${from}`, 'to'],
      [`?from=2027-13-01&to=2027-02-01`, 'from'],
      [`?from=${from}&to=2027-02-01&propertyIds=${foreign.id}`, 'propertyIds'],
      [`?from=${from}&to=2027-02-01&propertyIds=${property.id},nope`, 'propertyIds'],
    ];
    for (const [query, field] of invalid) {
      const response = await owner.client.get(`/orgs/${org.id}/calendar${query}`);
      expect(response.status, query).toBe(422);
      expect(
        (response.body.errors as { field: string }[]).map((e) => e.field),
        query,
      ).toContain(field);
    }
  });

  it('hides other tenants (404) and is readable by viewers', async () => {
    const { owner, org } = await workspace();
    await createProperty(owner.client, org, 'Home');
    const intruder = await workspace('Other Homes');
    const query = '?from=2027-01-01&to=2027-02-01';

    expect((await intruder.owner.client.get(`/orgs/${org.id}/calendar${query}`)).status).toBe(404);
    expect((await calendar(intruder.owner.client, intruder.org, query)).properties).toEqual([]);

    const viewer = await addMember(t, owner.client, org.id, 'viewer');
    expect((await calendar(viewer.client, org, query)).properties).toHaveLength(1);
  });
});
