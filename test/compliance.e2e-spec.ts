import type {
  Alert,
  ActivityEvent,
  BookingChannel,
  ComplianceOverview,
  ComplianceStatus,
  Organization,
  Paginated,
  PlanTier,
  ReservationKind,
  ReservationStatus,
} from '@stayledger/contracts';
import { Types } from 'mongoose';
import { EventBus } from '../src/common/events/event-bus.js';
import { ComplianceEnforcement, ComplianceLevels } from '../src/compliance/compliance-ports.js';
import { PropertyCompliance } from '../src/compliance/property-compliance.schema.js';
import { Organization as OrganizationModel } from '../src/organizations/schemas/organization.schema.js';
import { Property } from '../src/properties/property.schema.js';
import { Reservation } from '../src/reservations/reservation.schema.js';
import { addMember, createOrganization, signUpVerified } from './support/factories.js';
import { createTestApp, type TestApp } from './support/test-app.js';

/** Today is 15 June 2026 in every European time zone used below. */
const NOW = '2026-06-15T10:00:00Z';

describe('Compliance', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
    t.clock.set(NOW);
  });

  afterAll(async () => {
    await t.close();
  });

  async function insertProperty(
    organizationId: string,
    name: string,
    timezone = 'Europe/London',
  ): Promise<string> {
    const created = await t.connection.model<Property>(Property.name).create({
      organizationId: new Types.ObjectId(organizationId),
      name,
      address: { city: 'London', country: 'GB' },
      timezone,
      unitType: 'entire_home',
      color: '#0F766E',
    });
    return created._id.toHexString();
  }

  async function insertStay(
    organizationId: string,
    propertyId: string,
    checkIn: string,
    checkOut: string,
    options: { kind?: ReservationKind; status?: ReservationStatus; channel?: BookingChannel } = {},
  ): Promise<string> {
    const kind = options.kind ?? 'reservation';
    const created = await t.connection.model<Reservation>(Reservation.name).create({
      organizationId: new Types.ObjectId(organizationId),
      propertyId: new Types.ObjectId(propertyId),
      kind,
      status: options.status ?? 'confirmed',
      source: 'manual',
      channel: kind === 'block' ? null : (options.channel ?? 'direct'),
      checkIn,
      checkOut,
      nights: Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000),
    });
    return created._id.toHexString();
  }

  /** What the reservations module does after every manual change. */
  function reservationsChanged(organizationId: string, propertyIds: string[]): Promise<void> {
    return t.app
      .get(EventBus)
      .publish('reservations.changed', { organizationId, propertyIds, cause: 'manual' });
  }

  async function setPlan(organizationId: string, tier: PlanTier): Promise<void> {
    await t.connection
      .model<OrganizationModel>(OrganizationModel.name)
      .updateOne({ _id: new Types.ObjectId(organizationId) }, { $set: { 'plan.tier': tier } });
  }

  async function openAlerts(client: ReturnType<TestApp['client']>, org: Organization) {
    const response = await client.get(`/orgs/${org.id}/alerts?status=open&pageSize=100`);
    expect(response.status).toBe(200);
    return (response.body as Paginated<Alert>).items;
  }

  it('reports untracked properties and validates settings', async () => {
    const { client } = await signUpVerified(t);
    const org = await createOrganization(client);
    const propertyId = await insertProperty(org.id, 'Shoreditch Studio');
    await insertStay(org.id, propertyId, '2026-03-01', '2026-03-05');
    const path = `/orgs/${org.id}/properties/${propertyId}/compliance`;

    const untracked = await client.get(path);
    expect(untracked.status).toBe(200);
    expect(untracked.body).toMatchObject({
      propertyId,
      propertyName: 'Shoreditch Studio',
      year: 2026,
      level: 'not_tracked',
      cap: null,
      bookedNights: 4,
      settings: {
        propertyId,
        jurisdiction: null,
        capOverride: null,
        registrationNumber: null,
        priorNights: 0,
        priorNightsYear: null,
        enforceInExportFeeds: false,
        bufferNights: 2,
      },
    });

    const invalid: [object, string][] = [
      [{}, 'jurisdiction'],
      [{ jurisdiction: 'GB-XYZ' }, 'jurisdiction'],
      [{ jurisdiction: 'custom' }, 'capOverride'],
      [{ jurisdiction: 'custom', capOverride: 0 }, 'capOverride'],
      [{ jurisdiction: 'GB-LND', capOverride: 367 }, 'capOverride'],
      [{ jurisdiction: 'GB-LND', priorNights: 367 }, 'priorNights'],
      [{ jurisdiction: 'GB-LND', priorNights: null }, 'priorNights'],
      [{ jurisdiction: 'GB-LND', priorNights: 1.5 }, 'priorNights'],
      [{ jurisdiction: 'GB-LND', bufferNights: 31 }, 'bufferNights'],
      [{ jurisdiction: 'GB-LND', enforceInExportFeeds: 'yes' }, 'enforceInExportFeeds'],
      [{ jurisdiction: 'GB-LND', registrationNumber: 'x'.repeat(65) }, 'registrationNumber'],
      [{ jurisdiction: 'GB-LND', planTier: 'pro' }, 'planTier'],
    ];
    for (const [body, field] of invalid) {
      const response = await client.put(path, body);
      expect(response.status, JSON.stringify(body)).toBe(422);
      expect(response.body.code).toBe('validation_failed');
      expect((response.body.errors as { field: string }[]).map((e) => e.field)).toContain(field);
    }
    expect((await client.get(`${path}?year=1999`)).status).toBe(422);
    expect((await client.get(path)).body.level).toBe('not_tracked');
  });

  it('counts confirmed nights across channels and keeps settings when tracking stops', async () => {
    const { client } = await signUpVerified(t);
    const org = await createOrganization(client);
    const studio = await insertProperty(org.id, 'Shoreditch Studio');
    const other = await insertProperty(org.id, 'Aldgate Flat');
    await insertStay(org.id, studio, '2026-06-01', '2026-06-08', { channel: 'airbnb' });
    await insertStay(org.id, studio, '2026-07-01', '2026-07-11', { channel: 'direct' });
    await insertStay(org.id, studio, '2025-12-30', '2026-01-02', { channel: 'booking_com' });
    await insertStay(org.id, studio, '2026-08-01', '2026-08-05', { status: 'tentative' });
    await insertStay(org.id, studio, '2026-08-10', '2026-08-15', { status: 'cancelled' });
    await insertStay(org.id, studio, '2026-09-01', '2026-09-30', { kind: 'block' });

    const saved = await client.put(`/orgs/${org.id}/properties/${studio}/compliance`, {
      jurisdiction: 'GB-LND',
      priorNights: 40,
      registrationNumber: '  ab 123  ',
    });
    expect(saved.status).toBe(200);
    const status = saved.body as ComplianceStatus;
    expect(status).toMatchObject({
      level: 'ok',
      cap: 90,
      bookedNights: 7 + 10 + 1,
      stayedNights: 7 + 1,
      priorNights: 40,
      totalNights: 58,
      remainingNights: 32,
      limitReachedOn: null,
      enforcementActive: false,
      registration: { required: false, provided: true, valid: null },
      byChannel: [
        { channel: 'direct', nights: 10 },
        { channel: 'airbnb', nights: 7 },
        { channel: 'booking_com', nights: 1 },
      ],
    });
    expect(status.settings).toMatchObject({ registrationNumber: 'ab 123', priorNightsYear: 2026 });

    const overview = await client.get(`/orgs/${org.id}/compliance`);
    expect(overview.status).toBe(200);
    expect((overview.body as ComplianceOverview).year).toBe(2026);
    expect((overview.body as ComplianceOverview).statuses.map((s) => s.propertyId)).toEqual([
      studio,
      other,
    ]);

    // Prior nights belong to the year they were entered for.
    const lastYear = await client.get(`/orgs/${org.id}/properties/${studio}/compliance?year=2025`);
    expect(lastYear.body).toMatchObject({ year: 2025, bookedNights: 2, priorNights: 0 });

    const activity = await client.get(`/orgs/${org.id}/activity`);
    expect((activity.body as Paginated<ActivityEvent>).items[0]).toMatchObject({
      type: 'compliance.updated',
      propertyId: studio,
      summary: 'Compliance settings updated for Shoreditch Studio: London (Greater London)',
    });

    // Partial updates keep stored values; stopping keeps the document for later.
    const buffer = await client.put(`/orgs/${org.id}/properties/${studio}/compliance`, {
      jurisdiction: 'GB-LND',
      bufferNights: 5,
    });
    expect(buffer.body.settings).toMatchObject({ priorNights: 40, bufferNights: 5 });
    const stopped = await client.put(`/orgs/${org.id}/properties/${studio}/compliance`, {
      jurisdiction: null,
    });
    expect(stopped.status).toBe(200);
    expect(stopped.body).toMatchObject({ level: 'not_tracked', cap: null });
    expect(stopped.body.settings).toMatchObject({
      jurisdiction: null,
      priorNights: 40,
      registrationNumber: 'ab 123',
    });
    expect(
      await t.connection
        .model<PropertyCompliance>(PropertyCompliance.name)
        .countDocuments({ propertyId: new Types.ObjectId(studio) }),
    ).toBe(1);
  });

  it('requires a cap for custom rules, accepting a stored one', async () => {
    const { client } = await signUpVerified(t);
    const org = await createOrganization(client);
    const propertyId = await insertProperty(org.id, 'Custom Cottage');
    const path = `/orgs/${org.id}/properties/${propertyId}/compliance`;

    const first = await client.put(path, { jurisdiction: 'custom', capOverride: 60 });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ cap: 60, level: 'ok' });
    expect(
      (await client.put(path, { jurisdiction: 'custom', priorNights: 50 })).body,
    ).toMatchObject({ cap: 60, totalNights: 50, level: 'approaching' });
    expect((await client.put(path, { jurisdiction: 'custom', capOverride: null })).status).toBe(
      422,
    );
  });

  it('gates tracking and enforcement by plan', async () => {
    const { client } = await signUpVerified(t);
    const org = await createOrganization(client);
    const propertyId = await insertProperty(org.id, 'Plan Flat');
    const path = `/orgs/${org.id}/properties/${propertyId}/compliance`;

    await setPlan(org.id, 'host');
    const enforce = await client.put(path, { jurisdiction: 'GB-LND', enforceInExportFeeds: true });
    expect(enforce.status).toBe(409);
    expect(enforce.body.code).toBe('plan_limit_reached');
    expect((await client.put(path, { jurisdiction: 'GB-LND' })).status).toBe(200);

    await setPlan(org.id, 'free');
    const track = await client.put(path, { jurisdiction: 'FR-PAR' });
    expect(track.status).toBe(409);
    expect(track.body.code).toBe('plan_limit_reached');
    // Reading stays possible, and so does switching tracking off.
    expect((await client.get(path)).body.settings.jurisdiction).toBe('GB-LND');
    expect((await client.put(path, { jurisdiction: null })).status).toBe(200);
  });

  it('opens and resolves cap and registration alerts as reservations change', async () => {
    const owner = await signUpVerified(t);
    const org = await createOrganization(owner.client);
    const marais = await insertProperty(org.id, 'Marais Apartment', 'Europe/Paris');
    const path = `/orgs/${org.id}/properties/${marais}/compliance`;

    expect((await owner.client.put(path, { jurisdiction: 'FR-PAR', priorNights: 60 })).status).toBe(
      200,
    );
    let alerts = await openAlerts(owner.client, org);
    expect(alerts.map((a) => a.type)).toEqual(['registration_missing']);
    expect(alerts[0]).toMatchObject({
      severity: 'warning',
      propertyId: marais,
      title: 'Registration number missing for Marais Apartment',
    });

    const book = async (checkIn: string, checkOut: string, channel: BookingChannel) => {
      const response = await owner.client.post(`/orgs/${org.id}/reservations`, {
        propertyId: marais,
        kind: 'reservation',
        channel,
        checkIn,
        checkOut,
      });
      expect(response.status).toBe(201);
      return (response.body as { id: string }).id;
    };

    await book('2026-07-01', '2026-07-11', 'airbnb');
    alerts = await openAlerts(owner.client, org);
    const approaching = alerts.find((a) => a.type === 'cap_approaching');
    expect(approaching).toMatchObject({
      severity: 'warning',
      title: 'Marais Apartment is approaching its 2026 night limit',
    });
    expect(approaching?.message).toContain(
      'Marais Apartment has 70 of 90 nights booked in 2026 (Paris 90-night limit)',
    );

    t.mailbox.clear();
    const late = await book('2026-09-01', '2026-09-20', 'booking_com');
    alerts = await openAlerts(owner.client, org);
    expect(alerts.map((a) => a.type).sort()).toEqual(['cap_reached', 'registration_missing']);
    const reached = alerts.find((a) => a.type === 'cap_reached');
    expect(reached).toMatchObject({
      severity: 'critical',
      title: 'Marais Apartment is 1 night from its 2026 night limit',
    });
    expect(reached?.message).toContain('89 of 90 nights booked in 2026 (Paris 90-night limit)');
    expect(t.mailbox.last(owner.email).subject).toContain('Marais Apartment is 1 night from');

    // Re-processing the same state changes nothing and sends no second email.
    t.mailbox.clear();
    await reservationsChanged(org.id, [marais]);
    expect((await openAlerts(owner.client, org)).map((a) => a.id).sort()).toEqual(
      alerts.map((a) => a.id).sort(),
    );
    expect(t.mailbox.messages).toHaveLength(0);

    expect((await owner.client.post(`/orgs/${org.id}/reservations/${late}/cancel`)).status).toBe(
      200,
    );
    alerts = await openAlerts(owner.client, org);
    expect(alerts.map((a) => a.type).sort()).toEqual(['cap_approaching', 'registration_missing']);

    await owner.client.put(path, { jurisdiction: 'FR-PAR', registrationNumber: '7505600012345' });
    alerts = await openAlerts(owner.client, org);
    expect(alerts.map((a) => a.type)).toEqual(['cap_approaching']);

    await owner.client.put(path, { jurisdiction: null });
    expect(await openAlerts(owner.client, org)).toEqual([]);
    const resolved = await owner.client.get(`/orgs/${org.id}/alerts?status=resolved`);
    expect((resolved.body as Paginated<Alert>).total).toBe(4);
  });

  it('exposes enforcement and levels to other modules', async () => {
    const { client } = await signUpVerified(t);
    const org = await createOrganization(client);
    const studio = await insertProperty(org.id, 'Shoreditch Studio');
    const quiet = await insertProperty(org.id, 'Quiet Mews');
    const path = `/orgs/${org.id}/properties/${studio}/compliance`;
    await insertStay(org.id, studio, '2026-11-01', '2026-11-10', { channel: 'vrbo' });

    const saved = await client.put(path, {
      jurisdiction: 'GB-LND',
      priorNights: 79,
      enforceInExportFeeds: true,
      bufferNights: 2,
    });
    expect(saved.body).toMatchObject({
      totalNights: 88,
      level: 'at_limit',
      enforcementActive: true,
      limitReachedOn: null,
    });

    const enforcement = t.app.get<ComplianceEnforcement>(ComplianceEnforcement, { strict: false });
    const organizationId = new Types.ObjectId(org.id);
    expect(
      await enforcement.enforcementBlock(organizationId, new Types.ObjectId(studio), '2026-06-15'),
    ).toEqual({ start: '2026-06-15', end: '2027-01-01' });
    expect(
      await enforcement.enforcementBlock(organizationId, new Types.ObjectId(quiet), '2026-06-15'),
    ).toBeNull();

    const levels = await t.app
      .get<ComplianceLevels>(ComplianceLevels, { strict: false })
      .levels(organizationId, [new Types.ObjectId(studio), new Types.ObjectId(quiet)]);
    expect(Object.fromEntries(levels)).toEqual({ [studio]: 'at_limit', [quiet]: 'not_tracked' });

    // A plan without limit enforcement keeps the feeds open.
    await setPlan(org.id, 'host');
    expect(
      await enforcement.enforcementBlock(organizationId, new Types.ObjectId(studio), '2026-06-15'),
    ).toBeNull();
    expect((await client.get(path)).body.enforcementActive).toBe(false);
  });

  it('isolates tenants and enforces roles', async () => {
    const owner = await signUpVerified(t);
    const org = await createOrganization(owner.client);
    const propertyId = await insertProperty(org.id, 'Private Loft');
    const viewer = await addMember(t, owner.client, org.id, 'viewer');
    const manager = await addMember(t, owner.client, org.id, 'manager');
    const path = `/orgs/${org.id}/properties/${propertyId}/compliance`;

    expect((await viewer.client.get(path)).status).toBe(200);
    expect((await viewer.client.get(`/orgs/${org.id}/compliance`)).status).toBe(200);
    const denied = await viewer.client.put(path, { jurisdiction: 'GB-LND' });
    expect(denied.status).toBe(403);
    expect((await manager.client.put(path, { jurisdiction: 'GB-LND' })).status).toBe(200);

    const stranger = await signUpVerified(t);
    const strangerOrg = await createOrganization(stranger.client, 'Elsewhere');
    expect((await stranger.client.get(path)).status).toBe(404);
    expect((await stranger.client.get(`/orgs/${org.id}/compliance`)).status).toBe(404);
    expect((await stranger.client.put(path, { jurisdiction: null })).status).toBe(404);
    // Another tenant's property id under one's own workspace is not found either.
    const foreign = `/orgs/${strangerOrg.id}/properties/${propertyId}/compliance`;
    expect((await stranger.client.get(foreign)).status).toBe(404);
    expect((await stranger.client.put(foreign, { jurisdiction: 'GB-LND' })).status).toBe(404);
    expect((await owner.client.get(`/orgs/${org.id}/properties/nope/compliance`)).status).toBe(404);
    expect((await owner.client.get(path)).body.settings.jurisdiction).toBe('GB-LND');
  });
});
