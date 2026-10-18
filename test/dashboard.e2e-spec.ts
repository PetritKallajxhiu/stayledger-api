import type {
  BookingChannel,
  ConnectionHealth,
  DashboardSummary,
  PropertyStatus,
  ReservationKind,
  ReservationStatus,
} from '@stayledger/contracts';
import { Types } from 'mongoose';
import { AlertsService } from '../src/alerts/alerts.service.js';
import { ChannelConnection } from '../src/channels/schemas/connection.schema.js';
import { Property } from '../src/properties/property.schema.js';
import { Conflict } from '../src/reservations/conflict.schema.js';
import { Reservation } from '../src/reservations/reservation.schema.js';
import { addMember, createOrganization, signUpVerified } from './support/factories.js';
import { createTestApp, type TestApp } from './support/test-app.js';

/** 15 June 2026, midday in Amsterdam (the workspace time zone). */
const NOW = '2026-06-15T10:00:00Z';

describe('Dashboard', () => {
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
    status: PropertyStatus = 'active',
  ): Promise<string> {
    const created = await t.connection.model<Property>(Property.name).create({
      organizationId: new Types.ObjectId(organizationId),
      name,
      address: { city: 'Amsterdam', country: 'NL' },
      timezone: 'Europe/Amsterdam',
      unitType: 'entire_home',
      color: '#0F766E',
      status,
    });
    return created._id.toHexString();
  }

  async function insertEntry(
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
      blockReason: kind === 'block' ? 'owner_stay' : null,
      checkIn,
      checkOut,
      nights: Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000),
    });
    return created._id.toHexString();
  }

  async function insertConnection(
    organizationId: string,
    propertyId: string,
    health: ConnectionHealth,
    lastSuccessAt: Date | null = null,
  ): Promise<string> {
    const created = await t.connection.model<ChannelConnection>(ChannelConnection.name).create({
      organizationId: new Types.ObjectId(organizationId),
      propertyId: new Types.ObjectId(propertyId),
      channel: 'airbnb',
      urlEncrypted: 'v1.test',
      urlFingerprint: new Types.ObjectId().toHexString(),
      urlHint: 'www.airbnb.com/…/test.ics',
      health,
      paused: health === 'paused',
      lastSuccessAt,
      nextSyncAt: new Date(NOW),
    });
    return created._id.toHexString();
  }

  async function insertConflict(
    organizationId: string,
    propertyId: string,
    reservationIds: [string, string],
    status: 'open' | 'resolved',
  ): Promise<string> {
    const created = await t.connection.model<Conflict>(Conflict.name).create({
      organizationId: new Types.ObjectId(organizationId),
      propertyId: new Types.ObjectId(propertyId),
      key: [...reservationIds].sort().join(':'),
      type: 'double_booking',
      severity: 'critical',
      status,
      reservationIds: reservationIds.map((id) => new Types.ObjectId(id)),
      channels: ['airbnb', 'vrbo'],
      overlapStart: '2026-06-22',
      overlapEnd: '2026-06-23',
      nights: 1,
      detectedAt: new Date(NOW),
      resolvedAt: status === 'resolved' ? new Date(NOW) : null,
    });
    return created._id.toHexString();
  }

  it('summarises a known workspace', async () => {
    const { client } = await signUpVerified(t);
    const org = await createOrganization(client);
    const alpha = await insertProperty(org.id, 'Alpha House');
    const beta = await insertProperty(org.id, 'Beta Flat');
    const archived = await insertProperty(org.id, 'Gamma Old', 'archived');

    const leavingToday = await insertEntry(org.id, alpha, '2026-06-12', '2026-06-15');
    const arrivingToday = await insertEntry(org.id, alpha, '2026-06-15', '2026-06-18', {
      channel: 'booking_com',
    });
    const nextWeek = await insertEntry(org.id, alpha, '2026-06-20', '2026-06-25', {
      channel: 'airbnb',
    });
    const tentative = await insertEntry(org.id, alpha, '2026-06-22', '2026-06-23', {
      channel: 'vrbo',
      status: 'tentative',
    });
    await insertEntry(org.id, alpha, '2026-06-16', '2026-06-19', { status: 'cancelled' });
    await insertEntry(org.id, alpha, '2026-06-25', '2026-06-30', { kind: 'block' });
    await insertEntry(org.id, alpha, '2026-06-28', '2026-07-02');
    const longStay = await insertEntry(org.id, beta, '2026-06-10', '2026-06-20');
    await insertEntry(org.id, beta, '2026-07-10', '2026-07-20', { channel: 'airbnb' });
    const hidden = await insertEntry(org.id, archived, '2026-06-16', '2026-06-18');

    const hoursAgo = (hours: number) => new Date(Date.parse(NOW) - hours * 3_600_000);
    await insertConnection(org.id, alpha, 'healthy', hoursAgo(1));
    // Stored as healthy, but without a successful fetch for 4 hours: shown as stale.
    await insertConnection(org.id, beta, 'healthy', hoursAgo(4));
    const failing = await insertConnection(org.id, alpha, 'failing');
    await insertConnection(org.id, beta, 'paused');
    await insertConnection(org.id, beta, 'pending');
    await insertConnection(org.id, archived, 'healthy');

    const conflict = await insertConflict(org.id, alpha, [nextWeek, tentative], 'open');
    await insertConflict(org.id, alpha, [leavingToday, arrivingToday], 'resolved');
    await insertConflict(org.id, archived, [hidden, new Types.ObjectId().toHexString()], 'open');

    await t.app.get(AlertsService).open({
      organizationId: new Types.ObjectId(org.id),
      key: `feed_failing:${failing}`,
      type: 'feed_failing',
      severity: 'critical',
      title: 'Airbnb calendar for Alpha House is failing',
      message: 'The calendar no longer exists at this link.',
      propertyId: new Types.ObjectId(alpha),
      connectionId: new Types.ObjectId(failing),
    });
    expect(
      (
        await client.put(`/orgs/${org.id}/properties/${alpha}/compliance`, {
          jurisdiction: 'FR-PAR',
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await client.put(`/orgs/${org.id}/properties/${beta}/compliance`, {
          jurisdiction: 'NL-AMS',
          registrationNumber: '0363 0000 1111 2222',
          priorNights: 5,
        })
      ).status,
    ).toBe(200);

    const response = await client.get(`/orgs/${org.id}/dashboard`);
    expect(response.status).toBe(200);
    const summary = response.body as DashboardSummary;

    expect(summary.today).toBe('2026-06-15');
    expect(summary.properties).toEqual({ active: 2, archived: 1 });
    expect(summary.connections).toEqual({
      total: 5,
      healthy: 1,
      pending: 1,
      stale: 1,
      failing: 1,
      suspicious: 0,
      paused: 1,
    });
    expect(summary.upcomingArrivals.map((r) => r.id)).toEqual([arrivingToday, nextWeek, tentative]);
    expect(summary.upcomingArrivals[2]).toMatchObject({
      propertyId: alpha,
      status: 'tentative',
      channel: 'vrbo',
      checkIn: '2026-06-22',
      openConflictIds: [conflict],
    });
    expect(summary.upcomingDepartures.map((r) => r.id)).toEqual([
      leavingToday,
      arrivingToday,
      longStay,
    ]);
    expect(summary.inHouseTonight).toBe(2);
    // Alpha: 3 + 5 + 4 booked nights, 3 nights only blocked; Beta: 5 + 5 booked nights.
    expect(summary.occupancyNext30).toEqual({
      bookedNights: 22,
      availableNights: 57,
      ratio: 22 / 57,
    });
    expect(summary.conflicts).toEqual({ open: 1 });
    expect(summary.compliance).toEqual({
      tracked: 2,
      approaching: 1,
      atOrOverLimit: 0,
      missingRegistration: 1,
    });
    expect(summary.alerts.critical).toBe(1);
    expect(summary.alerts.warning).toBe(2);
    expect(summary.alerts.latest.map((a) => a.type)).toEqual([
      'feed_failing',
      'cap_approaching',
      'registration_missing',
    ]);
    expect(summary.recentActivity.map((a) => a.type)).toEqual([
      'compliance.updated',
      'compliance.updated',
    ]);
    expect(summary.recentActivity[0]?.propertyId).toBe(beta);
  });

  it('works for an empty workspace', async () => {
    const { client } = await signUpVerified(t);
    const org = await createOrganization(client);
    const response = await client.get(`/orgs/${org.id}/dashboard`);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      today: '2026-06-15',
      properties: { active: 0, archived: 0 },
      upcomingArrivals: [],
      inHouseTonight: 0,
      occupancyNext30: { bookedNights: 0, availableNights: 0, ratio: null },
      compliance: { tracked: 0, approaching: 0, atOrOverLimit: 0, missingRegistration: 0 },
    });
  });

  it('is readable by viewers and hidden from other workspaces', async () => {
    const owner = await signUpVerified(t);
    const org = await createOrganization(owner.client);
    const viewer = await addMember(t, owner.client, org.id, 'viewer');
    expect((await viewer.client.get(`/orgs/${org.id}/dashboard`)).status).toBe(200);

    const stranger = await signUpVerified(t);
    await createOrganization(stranger.client, 'Elsewhere');
    expect((await stranger.client.get(`/orgs/${org.id}/dashboard`)).status).toBe(404);
    expect((await t.client().get(`/orgs/${org.id}/dashboard`)).status).toBe(401);
  });
});
