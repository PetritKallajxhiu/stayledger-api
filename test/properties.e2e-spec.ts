import {
  type ActivityEvent,
  addDays,
  type Organization,
  type Paginated,
  PROPERTY_COLORS,
  type Property,
  type Reservation,
  todayIn,
} from '@stayledger/contracts';
import { Types } from 'mongoose';
import { addMember, createOrganization, signUpVerified } from './support/factories.js';
import { createTestApp, type TestApp, type TestClient } from './support/test-app.js';

const PROPERTY = {
  name: 'Canal House',
  address: { city: 'Amsterdam', country: 'NL' },
  timezone: 'Europe/Amsterdam',
  unitType: 'entire_home',
};

describe('Properties', () => {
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
    overrides: object = {},
  ): Promise<Property> {
    const response = await client.post(`/orgs/${org.id}/properties`, {
      ...PROPERTY,
      ...overrides,
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body as Property;
  }

  async function list(client: TestClient, org: Organization, query = '') {
    const response = await client.get(`/orgs/${org.id}/properties${query}`);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return response.body as Paginated<Property>;
  }

  function setPlan(org: Organization, tier: 'free' | 'trial') {
    return t.connection
      .collection('organizations')
      .updateOne({ _id: new Types.ObjectId(org.id) }, { $set: { 'plan.tier': tier } });
  }

  it('creates a property with defaults and empty stats', async () => {
    const { owner, org } = await workspace();
    const response = await owner.client.post(`/orgs/${org.id}/properties`, {
      name: '  Canal House  ',
      nickname: '  ',
      address: { line1: 'Prinsengracht 1', city: 'Amsterdam', country: 'NL' },
      timezone: 'Europe/Amsterdam',
      unitType: 'entire_home',
      bedrooms: 2,
      maxGuests: 4,
    });
    expect(response.status).toBe(201);
    const property = response.body as Property;
    expect(property).toMatchObject({
      name: 'Canal House',
      nickname: null,
      address: {
        line1: 'Prinsengracht 1',
        city: 'Amsterdam',
        region: null,
        postalCode: null,
        country: 'NL',
      },
      timezone: 'Europe/Amsterdam',
      unitType: 'entire_home',
      bedrooms: 2,
      maxGuests: 4,
      color: PROPERTY_COLORS[0],
      status: 'active',
      isDemo: false,
      stats: {
        connections: 0,
        syncHealth: null,
        upcomingReservations: 0,
        openConflicts: 0,
        complianceLevel: 'not_tracked',
      },
    });

    const fetched = await owner.client.get(`/orgs/${org.id}/properties/${property.id}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body).toEqual(property);

    const activity = (await owner.client.get(`/orgs/${org.id}/activity`))
      .body as Paginated<ActivityEvent>;
    expect(activity.items[0]).toMatchObject({
      type: 'property.created',
      summary: 'Property Canal House added',
      propertyId: property.id,
      entity: { type: 'property', id: property.id },
    });
  });

  it('validates input', async () => {
    const { owner, org } = await workspace();
    const invalid = await owner.client.post(`/orgs/${org.id}/properties`, {
      name: '  ',
      address: { city: '', country: 'nl' },
      timezone: 'Mars/Olympus',
      unitType: 'castle',
      bedrooms: -1,
      maxGuests: 2.5,
      color: 'teal',
    });
    expect(invalid.status).toBe(422);
    expect(invalid.body.code).toBe('validation_failed');
    const fields = new Set((invalid.body.errors as { field: string }[]).map((e) => e.field));
    expect([...fields].sort()).toEqual([
      'address.city',
      'address.country',
      'bedrooms',
      'color',
      'maxGuests',
      'name',
      'timezone',
      'unitType',
    ]);

    const missingAddress = await owner.client.post(`/orgs/${org.id}/properties`, {
      ...PROPERTY,
      address: undefined,
    });
    expect(missingAddress.status).toBe(422);
    expect(missingAddress.body.errors[0].field).toBe('address');

    const unknownField = await owner.client.post(`/orgs/${org.id}/properties`, {
      ...PROPERTY,
      rating: 5,
    });
    expect(unknownField.status).toBe(422);

    const unknownAddressField = await owner.client.post(`/orgs/${org.id}/properties`, {
      ...PROPERTY,
      address: { ...PROPERTY.address, planet: 'Earth' },
    });
    expect(unknownAddressField.status).toBe(422);
  });

  it('assigns the next unused palette colour to new properties', async () => {
    const { owner, org } = await workspace();
    const first = await createProperty(owner.client, org);
    const second = await createProperty(owner.client, org);
    const custom = await createProperty(owner.client, org, { color: '#0f766e' });
    const third = await createProperty(owner.client, org);
    expect([first.color, second.color, custom.color, third.color]).toEqual([
      PROPERTY_COLORS[0],
      PROPERTY_COLORS[1],
      PROPERTY_COLORS[0],
      PROPERTY_COLORS[2],
    ]);

    // Archived properties free their colour.
    await owner.client.post(`/orgs/${org.id}/properties/${second.id}/archive`);
    expect((await createProperty(owner.client, org)).color).toBe(PROPERTY_COLORS[1]);
  });

  it('lists with search, status filter, sorting and pagination', async () => {
    const { owner, org } = await workspace();
    const canal = await createProperty(owner.client, org, { nickname: 'C2B' });
    const beach = await createProperty(owner.client, org, {
      name: 'beach hut',
      address: { city: 'Zandvoort', country: 'NL' },
    });
    const alpine = await createProperty(owner.client, org, {
      name: 'Alpine Lodge (A+)',
      address: { city: 'Innsbruck', country: 'AT' },
      timezone: 'Europe/Vienna',
    });
    const names = (page: Paginated<Property>) => page.items.map((p) => p.name);

    const all = await list(owner.client, org);
    expect(names(all)).toEqual(['Alpine Lodge (A+)', 'beach hut', 'Canal House']);
    expect(all).toMatchObject({ total: 3, page: 1, pageSize: 25 });
    expect(names(await list(owner.client, org, '?sort=-name'))).toEqual([
      'Canal House',
      'beach hut',
      'Alpine Lodge (A+)',
    ]);
    expect(names(await list(owner.client, org, '?sort=createdAt'))).toEqual([
      canal.name,
      beach.name,
      alpine.name,
    ]);
    expect(names(await list(owner.client, org, '?sort=-createdAt'))).toEqual([
      alpine.name,
      beach.name,
      canal.name,
    ]);

    expect(names(await list(owner.client, org, '?search=AMSTER'))).toEqual(['Canal House']);
    expect(names(await list(owner.client, org, '?search=c2b'))).toEqual(['Canal House']);
    expect(names(await list(owner.client, org, '?search=(A%2B)'))).toEqual(['Alpine Lodge (A+)']);
    expect(names(await list(owner.client, org, '?search=.*'))).toEqual([]);

    const secondPage = await list(owner.client, org, '?pageSize=2&page=2');
    expect(secondPage).toMatchObject({ total: 3, page: 2, pageSize: 2 });
    expect(names(secondPage)).toEqual(['Canal House']);

    await owner.client.post(`/orgs/${org.id}/properties/${beach.id}/archive`);
    expect(names(await list(owner.client, org))).toEqual(['Alpine Lodge (A+)', 'Canal House']);
    expect(names(await list(owner.client, org, '?status=archived'))).toEqual(['beach hut']);

    for (const query of ['?sort=rating', '?status=deleted', '?pageSize=1000', '?page=0']) {
      expect((await owner.client.get(`/orgs/${org.id}/properties${query}`)).status, query).toBe(
        422,
      );
    }
  });

  it('updates a property', async () => {
    const { owner, org } = await workspace();
    const property = await createProperty(owner.client, org, { nickname: 'CH', bedrooms: 3 });

    const updated = await owner.client.patch(`/orgs/${org.id}/properties/${property.id}`, {
      name: 'Canal House II',
      nickname: '',
      address: { city: 'Haarlem', postalCode: '2011 AB', country: 'NL' },
      bedrooms: null,
      color: '#be185d',
    });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({
      id: property.id,
      name: 'Canal House II',
      nickname: null,
      address: { line1: null, city: 'Haarlem', region: null, postalCode: '2011 AB', country: 'NL' },
      bedrooms: null,
      color: '#BE185D',
      timezone: 'Europe/Amsterdam',
    });

    const unchanged = await owner.client.patch(`/orgs/${org.id}/properties/${property.id}`, {});
    expect(unchanged.status).toBe(200);
    expect((unchanged.body as Property).name).toBe('Canal House II');

    for (const body of [{ name: null }, { timezone: 'Nowhere/City' }, { address: null }]) {
      const invalid = await owner.client.patch(`/orgs/${org.id}/properties/${property.id}`, body);
      expect(invalid.status, JSON.stringify(body)).toBe(422);
    }

    const activity = (await owner.client.get(`/orgs/${org.id}/activity`))
      .body as Paginated<ActivityEvent>;
    expect(activity.items[0]).toMatchObject({
      type: 'property.updated',
      summary: 'Property Canal House II updated',
    });
  });

  it('archives and restores within the plan limit', async () => {
    const { owner, org } = await workspace();
    await setPlan(org, 'free');
    const first = await createProperty(owner.client, org);

    const blocked = await owner.client.post(`/orgs/${org.id}/properties`, PROPERTY);
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe('plan_limit_reached');

    const archived = await owner.client.post(`/orgs/${org.id}/properties/${first.id}/archive`);
    expect(archived.status).toBe(200);
    expect((archived.body as Property).status).toBe('archived');
    const again = await owner.client.post(`/orgs/${org.id}/properties/${first.id}/archive`);
    expect(again.status).toBe(200);
    expect((again.body as Property).status).toBe('archived');

    const second = await createProperty(owner.client, org, { name: 'Second Home' });
    const restoreBlocked = await owner.client.post(
      `/orgs/${org.id}/properties/${first.id}/restore`,
    );
    expect(restoreBlocked.status).toBe(409);
    expect(restoreBlocked.body.code).toBe('plan_limit_reached');

    await owner.client.post(`/orgs/${org.id}/properties/${second.id}/archive`);
    const restored = await owner.client.post(`/orgs/${org.id}/properties/${first.id}/restore`);
    expect(restored.status).toBe(200);
    expect((restored.body as Property).status).toBe('active');
    const restoredAgain = await owner.client.post(`/orgs/${org.id}/properties/${first.id}/restore`);
    expect(restoredAgain.status).toBe(200);

    const activity = (await owner.client.get(`/orgs/${org.id}/activity?pageSize=100`))
      .body as Paginated<ActivityEvent>;
    const types = activity.items.map((event) => event.type);
    expect(types.filter((type) => type === 'property.archived')).toHaveLength(2);
    expect(types.filter((type) => type === 'property.restored')).toHaveLength(1);
  });

  it('keeps concurrent creations and restores within the plan limit', async () => {
    const { owner, org } = await workspace();
    await setPlan(org, 'free');
    const created = await Promise.all(
      [1, 2, 3, 4, 5, 6].map((n) =>
        owner.client.post(`/orgs/${org.id}/properties`, { ...PROPERTY, name: `Flat ${n}` }),
      ),
    );
    expect(created.every((r) => r.status === 201 || r.body.code === 'plan_limit_reached')).toBe(
      true,
    );
    const usage = async () =>
      ((await owner.client.get(`/orgs/${org.id}`)).body as Organization).plan.usage.properties;
    expect(await usage()).toBeLessThanOrEqual(1);
    expect((await list(owner.client, org)).total).toBe(await usage());

    // Two archived properties restored at once cannot both become active either.
    await setPlan(org, 'trial');
    const archived = await Promise.all(
      ['Old Barn', 'Old Mill'].map((name) => createProperty(owner.client, org, { name })),
    );
    for (const property of (await list(owner.client, org)).items) {
      await owner.client.post(`/orgs/${org.id}/properties/${property.id}/archive`);
    }
    await setPlan(org, 'free');
    await Promise.all(
      archived.map((property) =>
        owner.client.post(`/orgs/${org.id}/properties/${property.id}/restore`),
      ),
    );
    expect(await usage()).toBeLessThanOrEqual(1);
  });

  it('computes stats per property in list and detail views', async () => {
    const { owner, org } = await workspace();
    const home = await createProperty(owner.client, org, { name: 'Home' });
    const other = await createProperty(owner.client, org, { name: 'Other' });
    const organizationId = new Types.ObjectId(org.id);
    const connection = (propertyId: string, health: string) => ({
      organizationId,
      propertyId: new Types.ObjectId(propertyId),
      channel: 'airbnb',
      label: null,
      urlEncrypted: 'encrypted',
      urlFingerprint: `fingerprint-${health}-${propertyId}`,
      urlHint: 'www.airbnb.com/…/1234.ics',
      isDemo: false,
      paused: false,
      health,
      nextSyncAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await t.connection
      .collection('channel_connections')
      .insertMany([
        connection(home.id, 'healthy'),
        connection(home.id, 'stale'),
        connection(other.id, 'failing'),
      ]);

    const today = todayIn('Europe/Amsterdam', t.clock.now());
    const reserve = async (checkIn: number, checkOut: number, extra: object = {}) => {
      const response = await owner.client.post(`/orgs/${org.id}/reservations`, {
        propertyId: home.id,
        kind: 'reservation',
        channel: 'direct',
        checkIn: addDays(today, checkIn),
        checkOut: addDays(today, checkOut),
        ...extra,
      });
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      return response.body as Reservation;
    };
    await reserve(-10, -8); // past
    await reserve(-1, 1); // in house: checks out after today
    await reserve(5, 8);
    await reserve(6, 9, { channel: 'airbnb' }); // overlaps the previous stay
    await reserve(20, 25, { kind: 'block' }); // blocks are not reservations
    const cancelled = await reserve(30, 32);
    await owner.client.post(`/orgs/${org.id}/reservations/${cancelled.id}/cancel`);

    const page = await list(owner.client, org);
    const stats = Object.fromEntries(page.items.map((p) => [p.name, p.stats]));
    expect(stats).toEqual({
      Home: {
        connections: 2,
        syncHealth: 'stale',
        upcomingReservations: 3,
        openConflicts: 1,
        complianceLevel: 'not_tracked',
      },
      Other: {
        connections: 1,
        syncHealth: 'failing',
        upcomingReservations: 0,
        openConflicts: 0,
        complianceLevel: 'not_tracked',
      },
    });
    const detail = await owner.client.get(`/orgs/${org.id}/properties/${home.id}`);
    expect((detail.body as Property).stats).toEqual(stats['Home']);
  });

  it('hides other tenants’ properties (404) and malformed ids', async () => {
    const { owner, org } = await workspace();
    const property = await createProperty(owner.client, org);
    const intruder = await workspace('Other Homes');

    const base = `/orgs/${org.id}/properties`;
    expect((await intruder.owner.client.get(base)).status).toBe(404);
    expect((await intruder.owner.client.post(base, PROPERTY)).status).toBe(404);
    expect((await intruder.owner.client.get(`${base}/${property.id}`)).status).toBe(404);

    // The property id inside the intruder's own workspace does not exist either.
    const own = `/orgs/${intruder.org.id}/properties/${property.id}`;
    expect((await intruder.owner.client.get(own)).status).toBe(404);
    expect((await intruder.owner.client.patch(own, { name: 'Hijacked' })).status).toBe(404);
    expect((await intruder.owner.client.post(`${own}/archive`)).status).toBe(404);
    expect((await intruder.owner.client.post(`${own}/restore`)).status).toBe(404);
    expect(
      (await intruder.owner.client.get(`/orgs/${intruder.org.id}/properties/nope`)).status,
    ).toBe(404);
    expect((await list(intruder.owner.client, intruder.org)).total).toBe(0);

    const unchanged = await owner.client.get(`${base}/${property.id}`);
    expect((unchanged.body as Property).name).toBe('Canal House');
  });

  it('lets viewers read but not change properties', async () => {
    const { owner, org } = await workspace();
    const property = await createProperty(owner.client, org);
    const viewer = await addMember(t, owner.client, org.id, 'viewer');
    const base = `/orgs/${org.id}/properties`;

    expect((await viewer.client.get(base)).status).toBe(200);
    expect((await viewer.client.get(`${base}/${property.id}`)).status).toBe(200);
    expect((await viewer.client.post(base, PROPERTY)).status).toBe(403);
    expect((await viewer.client.patch(`${base}/${property.id}`, { name: 'Nope' })).status).toBe(
      403,
    );
    expect((await viewer.client.post(`${base}/${property.id}/archive`)).status).toBe(403);
    expect((await viewer.client.post(`${base}/${property.id}/restore`)).status).toBe(403);
  });
});
