import type {
  Alert,
  ComplianceOverview,
  DashboardSummary,
  DemoDataResult,
  ExportFeed as ExportFeedDto,
  Organization,
  Paginated,
  Property as PropertyDto,
} from '@stayledger/contracts';
import { type Model, Types } from 'mongoose';
import request from 'supertest';
import { Alert as AlertModel } from '../src/alerts/alert.schema.js';
import { ChannelConnection } from '../src/channels/schemas/connection.schema.js';
import { ExportFeed } from '../src/channels/schemas/export-feed.schema.js';
import { SyncRun } from '../src/channels/schemas/sync-run.schema.js';
import { PropertyCompliance } from '../src/compliance/property-compliance.schema.js';
import { Property } from '../src/properties/property.schema.js';
import { Conflict } from '../src/reservations/conflict.schema.js';
import { Reservation } from '../src/reservations/reservation.schema.js';
import { addMember, createOrganization, signUpVerified } from './support/factories.js';
import { IcalTestServer, icsCalendar } from './support/ical-server.js';
import { createTestApp, type TestApp, type TestClient } from './support/test-app.js';

/** 18 October 2026: every demo stay (up to D+53) falls in the same calendar year. */
const NOW = '2026-10-18T09:00:00Z';

describe('Demo data', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
    t.clock.set(NOW);
  });

  afterAll(async () => {
    await t.close();
  });

  function model<T>(name: string): Model<T> {
    return t.connection.model<T>(name);
  }

  /** Documents of every collection the demo touches, for one organization. */
  async function counts(organizationId: string) {
    const organization = { organizationId: new Types.ObjectId(organizationId) };
    const [properties, connections, syncRuns, exportFeeds, reservations, conflicts, compliance] =
      await Promise.all([
        model<Property>(Property.name).countDocuments(organization),
        model<ChannelConnection>(ChannelConnection.name).countDocuments(organization),
        model<SyncRun>(SyncRun.name).countDocuments(organization),
        model<ExportFeed>(ExportFeed.name).countDocuments(organization),
        model<Reservation>(Reservation.name).countDocuments(organization),
        model<Conflict>(Conflict.name).countDocuments(organization),
        model<PropertyCompliance>(PropertyCompliance.name).countDocuments(organization),
      ]);
    return { properties, connections, syncRuns, exportFeeds, reservations, conflicts, compliance };
  }

  async function demoPropertyId(organizationId: string, name: string): Promise<string> {
    const property = await model<Property>(Property.name)
      .findOne({ organizationId: new Types.ObjectId(organizationId), name, isDemo: true })
      .lean();
    if (!property) throw new Error(`demo property ${name} not found`);
    return property._id.toHexString();
  }

  async function openAlerts(client: TestClient, organizationId: string): Promise<Alert[]> {
    const response = await client.get(`/orgs/${organizationId}/alerts?status=open&pageSize=100`);
    return (response.body as Paginated<Alert>).items;
  }

  it('loads the demo workspace once', async () => {
    const { client } = await signUpVerified(t);
    const org = await createOrganization(client, 'Demo Rentals');

    const loaded = await client.post(`/orgs/${org.id}/demo-data`);
    expect(loaded.status).toBe(201);
    const result = loaded.body as DemoDataResult;
    expect(result).toMatchObject({ properties: 4, connections: 10 });
    expect(result.reservations).toBe(
      await model<Reservation>(Reservation.name).countDocuments({
        organizationId: new Types.ObjectId(org.id),
        kind: 'reservation',
        status: { $ne: 'cancelled' },
      }),
    );
    expect(result.reservations).toBeGreaterThanOrEqual(20);

    const again = await client.post(`/orgs/${org.id}/demo-data`);
    expect(again.status).toBe(409);
    expect(((await client.get(`/orgs/${org.id}`)).body as Organization).hasDemoData).toBe(true);

    // Demo properties never use up the plan's property allowance.
    expect(((await client.get(`/orgs/${org.id}`)).body as Organization).plan.usage.properties).toBe(
      0,
    );
    const properties = (await client.get(`/orgs/${org.id}/properties`))
      .body as Paginated<PropertyDto>;
    expect(properties.items.map((p) => [p.name, p.isDemo])).toEqual([
      ['Canal House Loft', true],
      ['Lisbon Garden House', true],
      ['Marais Apartment', true],
      ['Shoreditch Studio', true],
    ]);

    // Manual demo entries.
    const shoreditch = await demoPropertyId(org.id, 'Shoreditch Studio');
    const direct = await model<Reservation>(Reservation.name)
      .findOne({ propertyId: new Types.ObjectId(shoreditch), connectionId: null })
      .lean();
    expect(direct).toMatchObject({
      kind: 'reservation',
      source: 'demo',
      channel: 'direct',
      guestName: 'Direct guest (demo)',
      checkIn: '2026-11-27',
      checkOut: '2026-12-01',
      isDemo: true,
    });

    // The Holidu feed fails like a real link returning 404.
    const lisbon = await demoPropertyId(org.id, 'Lisbon Garden House');
    const holidu = await model<ChannelConnection>(ChannelConnection.name)
      .findOne({ propertyId: new Types.ObjectId(lisbon), channel: 'holidu' })
      .lean();
    expect(holidu).toMatchObject({ isDemo: true, health: 'failing' });
    expect(holidu?.lastError?.code).toBe('http_not_found');

    // Lisbon's Airbnb and Vrbo stays overlap for two nights.
    const conflict = await model<Conflict>(Conflict.name)
      .findOne({ propertyId: new Types.ObjectId(lisbon), status: 'open' })
      .lean();
    expect(conflict).toMatchObject({
      type: 'double_booking',
      overlapStart: '2026-10-25',
      overlapEnd: '2026-10-27',
      nights: 2,
    });

    const feeds = await model<ExportFeed>(ExportFeed.name)
      .find({ organizationId: new Types.ObjectId(org.id) })
      .lean();
    expect(feeds).toHaveLength(6);
    expect(feeds.every((feed) => feed.isDemo)).toBe(true);
    expect(feeds.some((feed) => feed.propertyId.toHexString() === lisbon)).toBe(false);

    const overview = (await client.get(`/orgs/${org.id}/compliance`)).body as ComplianceOverview;
    const byName = Object.fromEntries(overview.statuses.map((s) => [s.propertyName, s]));
    expect(byName['Canal House Loft']).toMatchObject({
      level: 'approaching',
      cap: 30,
      totalNights: 24,
      registration: { required: true, provided: true, valid: null },
    });
    expect(byName['Shoreditch Studio']).toMatchObject({
      level: 'at_limit',
      cap: 90,
      totalNights: 89,
      enforcementActive: true,
    });
    expect(byName['Marais Apartment']).toMatchObject({
      level: 'ok',
      totalNights: 40,
      registration: { required: true, provided: false, valid: null },
    });
    expect(byName['Lisbon Garden House']?.level).toBe('not_tracked');

    // A feed alert only opens after a second failure in a row, so Holidu shows as failing first.
    const alertTypes = (await openAlerts(client, org.id)).map((a) => a.type);
    expect(alertTypes.sort()).toEqual([
      'cap_approaching',
      'cap_reached',
      'double_booking',
      'registration_missing',
    ]);

    const dashboard = (await client.get(`/orgs/${org.id}/dashboard`)).body as DashboardSummary;
    expect(dashboard.properties).toEqual({ active: 4, archived: 0 });
    expect(dashboard.connections.total).toBe(10);
    expect(dashboard.connections.failing).toBe(1);
    expect(dashboard.conflicts.open).toBeGreaterThanOrEqual(1);
    expect(dashboard.compliance).toEqual({
      tracked: 3,
      approaching: 1,
      atOrOverLimit: 1,
      missingRegistration: 1,
    });
    expect(dashboard.upcomingArrivals.length).toBeGreaterThan(0);
    expect(dashboard.recentActivity.map((a) => a.type)).toContain('demo.loaded');
  });

  it('never emails anyone about demo data, but still raises its alerts', async () => {
    const { client, email } = await signUpVerified(t);
    const org = await createOrganization(client, 'Quiet Demo');
    t.mailbox.clear();

    expect((await client.post(`/orgs/${org.id}/demo-data`)).status).toBe(201);
    const lisbon = await demoPropertyId(org.id, 'Lisbon Garden House');
    const alerts = await openAlerts(client, org.id);
    expect(alerts).toContainEqual(
      expect.objectContaining({ type: 'double_booking', severity: 'critical', propertyId: lisbon }),
    );
    expect(alerts.filter((alert) => alert.severity === 'critical').length).toBeGreaterThan(0);
    expect(t.mailbox.messages).toEqual([]);

    // The Holidu demo feed keeps failing; its alert turns critical without an email either.
    const holidu = await model<ChannelConnection>(ChannelConnection.name)
      .findOne({ propertyId: new Types.ObjectId(lisbon), channel: 'holidu' })
      .lean();
    for (let attempt = 0; attempt < 6; attempt += 1) {
      t.clock.advance(61_000);
      const synced = await client.post(
        `/orgs/${org.id}/connections/${holidu!._id.toHexString()}/sync`,
      );
      expect(synced.status).toBe(200);
    }
    expect(await openAlerts(client, org.id)).toContainEqual(
      expect.objectContaining({ type: 'feed_failing', severity: 'critical' }),
    );
    expect(t.mailbox.messages).toEqual([]);

    // Real properties in the same workspace still email the team.
    const created = await client.post(`/orgs/${org.id}/properties`, {
      name: 'Real Harbour Flat',
      address: { city: 'Lisbon', country: 'PT' },
      timezone: 'Europe/Lisbon',
      unitType: 'entire_home',
    });
    expect(created.status).toBe(201);
    for (const channel of ['direct', 'airbnb']) {
      const reserved = await client.post(`/orgs/${org.id}/reservations`, {
        propertyId: (created.body as PropertyDto).id,
        kind: 'reservation',
        channel,
        checkIn: '2026-11-10',
        checkOut: '2026-11-13',
      });
      expect(reserved.status).toBe(201);
    }
    expect(t.mailbox.messages.map((message) => [message.to, message.subject])).toEqual([
      [email, '[Quiet Demo] Double booking at Real Harbour Flat'],
    ]);
  });

  it('removes only demo data', async () => {
    const { client } = await signUpVerified(t);
    const org = await createOrganization(client, 'Real And Demo');
    const created = await client.post(`/orgs/${org.id}/properties`, {
      name: 'Real Riverside Flat',
      address: { city: 'Amsterdam', country: 'NL' },
      timezone: 'Europe/Amsterdam',
      unitType: 'entire_home',
    });
    expect(created.status).toBe(201);
    const real = (created.body as PropertyDto).id;
    await model<Reservation>(Reservation.name).create({
      organizationId: new Types.ObjectId(org.id),
      propertyId: new Types.ObjectId(real),
      kind: 'reservation',
      status: 'confirmed',
      source: 'manual',
      channel: 'direct',
      checkIn: '2026-11-02',
      checkOut: '2026-11-05',
      nights: 3,
    });
    expect(
      (
        await client.put(`/orgs/${org.id}/properties/${real}/compliance`, {
          jurisdiction: 'NL-AMS',
        })
      ).status,
    ).toBe(200);
    const before = await counts(org.id);
    const realAlerts = (await openAlerts(client, org.id)).map((a) => a.id);
    expect(realAlerts).toHaveLength(1);

    expect((await client.post(`/orgs/${org.id}/demo-data`)).status).toBe(201);
    expect((await counts(org.id)).properties).toBe(before.properties + 4);

    const removed = await client.delete(`/orgs/${org.id}/demo-data`);
    expect(removed.status).toBe(204);
    expect(await counts(org.id)).toEqual(before);
    expect((await openAlerts(client, org.id)).map((a) => a.id)).toEqual(realAlerts);
    expect(
      await model<AlertModel>(AlertModel.name).countDocuments({
        organizationId: new Types.ObjectId(org.id),
        propertyId: { $ne: new Types.ObjectId(real) },
      }),
    ).toBe(0);
    expect(((await client.get(`/orgs/${org.id}`)).body as Organization).hasDemoData).toBe(false);
    expect((await client.get(`/orgs/${org.id}/properties/${real}`)).status).toBe(200);
    const activity = await client.get(`/orgs/${org.id}/activity`);
    expect(activity.body.items[0]).toMatchObject({ type: 'demo.removed' });

    // Removing twice is harmless, and the demo can be loaded again.
    expect((await client.delete(`/orgs/${org.id}/demo-data`)).status).toBe(204);
    expect((await client.post(`/orgs/${org.id}/demo-data`)).status).toBe(201);
  });

  it('keeps demo properties as sample data that cannot carry real calendars', async () => {
    const feeds = new IcalTestServer();
    await feeds.start();
    feeds.serve('/real.ics', icsCalendar('2026-10-18', [{ uid: 'r1@x', from: 3, to: 5 }]));
    try {
      const { client } = await signUpVerified(t);
      const org = await createOrganization(client, 'Free Plan Host');
      await t.connection
        .collection('organizations')
        .updateOne({ _id: new Types.ObjectId(org.id) }, { $set: { 'plan.tier': 'free' } });
      const real = await client.post(`/orgs/${org.id}/properties`, {
        name: 'Real Flat',
        address: { city: 'Amsterdam', country: 'NL' },
        timezone: 'Europe/Amsterdam',
        unitType: 'entire_home',
      });
      expect(real.status).toBe(201);
      expect((await client.post(`/orgs/${org.id}/demo-data`)).status).toBe(201);

      // Demo properties stay outside the plan, so they cannot be used for real homes.
      const canal = await demoPropertyId(org.id, 'Canal House Loft');
      const connected = await client.post(`/orgs/${org.id}/connections`, {
        propertyId: canal,
        channel: 'vrbo',
        url: feeds.url('/real.ics'),
      });
      expect(connected.status).toBe(409);
      const exported = await client.post(`/orgs/${org.id}/export-feeds`, {
        propertyId: canal,
        destination: 'vrbo',
      });
      expect(exported.status).toBe(409);
      expect(exported.body.detail).toBe(connected.body.detail);
      expect(connected.body.detail).toContain('Demo properties only hold sample data');
      expect(feeds.requests).toHaveLength(0);
      expect(
        ((await client.get(`/orgs/${org.id}`)).body as Organization).plan.usage.properties,
      ).toBe(1);

      // Nor can the hub links the demo created publish one: renamed and filled with real stays,
      // a demo property would otherwise work as an extra listing outside the plan.
      expect(
        (await client.patch(`/orgs/${org.id}/properties/${canal}`, { name: 'Second Flat' })).status,
      ).toBe(200);
      const stay = await client.post(`/orgs/${org.id}/reservations`, {
        propertyId: canal,
        kind: 'reservation',
        channel: 'direct',
        checkIn: '2026-12-20',
        checkOut: '2026-12-27',
        guestName: 'Real guest',
      });
      expect(stay.status).toBe(201);
      const hubLinks = (await client.get(`/orgs/${org.id}/export-feeds?propertyId=${canal}`))
        .body as ExportFeedDto[];
      expect(hubLinks.length).toBeGreaterThan(0);
      for (const feed of hubLinks) {
        const published = await request(t.app.getHttpServer()).get(new URL(feed.url!).pathname);
        expect(published.status).toBe(404);
        expect(published.text).not.toContain('20261220');
      }
    } finally {
      await feeds.stop();
    }
  });

  it('requires org:update and hides other workspaces', async () => {
    const owner = await signUpVerified(t);
    const org = await createOrganization(owner.client, 'Guarded');
    const manager = await addMember(t, owner.client, org.id, 'manager');
    const viewer = await addMember(t, owner.client, org.id, 'viewer');
    expect((await manager.client.post(`/orgs/${org.id}/demo-data`)).status).toBe(403);
    expect((await viewer.client.delete(`/orgs/${org.id}/demo-data`)).status).toBe(403);

    const stranger = await signUpVerified(t);
    expect((await stranger.client.post(`/orgs/${org.id}/demo-data`)).status).toBe(404);
    expect((await stranger.client.delete(`/orgs/${org.id}/demo-data`)).status).toBe(404);
    expect((await counts(org.id)).properties).toBe(0);
  });
});
