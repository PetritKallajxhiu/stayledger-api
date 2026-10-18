import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  addDays,
  type DashboardSummary,
  type IsoDate,
  type PropertyStatus,
  todayIn,
} from '@stayledger/contracts';
import type { Model, Types } from 'mongoose';
import { ActivityService } from '../activity/activity.service.js';
import { AlertsService } from '../alerts/alerts.service.js';
import {
  ChannelConnection,
  type ChannelConnectionRecord,
} from '../channels/schemas/connection.schema.js';
import { echoingFeeds, ExportFeed } from '../channels/schemas/export-feed.schema.js';
import { effectiveHealth } from '../channels/sync/sync-policy.js';
import type { TenantContext } from '../common/http/request-context.js';
import { Clock } from '../common/time/clock.js';
import { ComplianceEvaluator, type EvaluatedProperty } from '../compliance/compliance-evaluator.js';
import { OrganizationsService } from '../organizations/organizations.service.js';
import { Property } from '../properties/property.schema.js';
import { Conflict } from '../reservations/conflict.schema.js';
import { ConflictsService } from '../reservations/conflicts/conflicts.service.js';
import {
  EXPORTED_FEED_FIELDS,
  type ExportedFeedRecord,
  findEchoes,
} from '../reservations/conflicts/echoes.js';
import { toReservationDto } from '../reservations/reservation.presenter.js';
import { Reservation, type ReservationRecord } from '../reservations/reservation.schema.js';
import { complianceCounts, connectionCounts, propertyCounts } from './dashboard-summary.js';
import { OCCUPANCY_WINDOW_DAYS, occupancy } from './occupancy.js';

const UPCOMING_DAYS = 7;
const UPCOMING_LIMIT = 10;
const LATEST_ALERTS = 5;
const RECENT_ACTIVITY = 8;
/** Entries that still occupy the calendar. */
const LIVE = ['confirmed', 'tentative'] as const;

function byDateThenId(field: 'checkIn' | 'checkOut') {
  return (a: ReservationRecord, b: ReservationRecord) =>
    a[field].localeCompare(b[field]) || a._id.toHexString().localeCompare(b._id.toHexString());
}

/**
 * The workspace home screen. "Today" is the organization's date; every figure
 * covers active properties only, with a fixed number of queries. Platforms
 * echoing our export feeds are not guests, so they never count as arrivals,
 * departures, stays tonight or booked nights.
 */
@Injectable()
export class DashboardService {
  constructor(
    @InjectModel(Property.name) private readonly properties: Model<Property>,
    @InjectModel(ChannelConnection.name) private readonly connections: Model<ChannelConnection>,
    @InjectModel(Reservation.name) private readonly reservations: Model<Reservation>,
    @InjectModel(Conflict.name) private readonly conflicts: Model<Conflict>,
    @InjectModel(ExportFeed.name) private readonly exportFeeds: Model<ExportFeed>,
    private readonly organizations: OrganizationsService,
    private readonly conflictsService: ConflictsService,
    private readonly compliance: ComplianceEvaluator,
    private readonly alerts: AlertsService,
    private readonly activity: ActivityService,
    private readonly clock: Clock,
  ) {}

  async summary(tenant: TenantContext): Promise<DashboardSummary> {
    const organizationId = tenant.organizationObjectId;
    const organization = await this.organizations.load(organizationId);
    const now = this.clock.now();
    const today = todayIn(organization.timezone, now);
    const [statusRows, active] = await Promise.all([
      this.properties.aggregate<{ _id: PropertyStatus; count: number }>([
        { $match: { organizationId } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      this.properties
        .find({ organizationId, status: 'active' }, { name: 1, timezone: 1 })
        .lean<EvaluatedProperty[]>(),
    ]);
    const propertyIds = active.map((property) => property._id);
    const week = addDays(today, UPCOMING_DAYS);

    const [
      connections,
      entries,
      alertCounts,
      latestAlerts,
      openConflicts,
      statuses,
      recentActivity,
    ] = await Promise.all([
      this.connections
        .find(
          { organizationId, propertyId: { $in: propertyIds } },
          { health: 1, paused: 1, lastSuccessAt: 1 },
        )
        .lean<Pick<ChannelConnectionRecord, 'health' | 'paused' | 'lastSuccessAt'>[]>(),
      // From yesterday, so stays ending today are departures.
      this.liveEntries(
        organizationId,
        propertyIds,
        addDays(today, -1),
        addDays(today, OCCUPANCY_WINDOW_DAYS),
        now,
      ),
      this.alerts.counts(organizationId),
      this.alerts.latestActive(organizationId, LATEST_ALERTS),
      this.conflicts.countDocuments({
        organizationId,
        status: 'open',
        propertyId: { $in: propertyIds },
      }),
      // Summary levels do not depend on the plan's enforcement entitlement.
      this.compliance.statuses(organizationId, active, {
        limitEnforcement: false,
        trackedOnly: true,
      }),
      this.activity.latest(organizationId, RECENT_ACTIVITY),
    ]);

    const guestStays = entries.filter((entry) => entry.kind === 'reservation');
    const arrivals = guestStays
      .filter((stay) => stay.checkIn >= today && stay.checkIn <= week)
      .sort(byDateThenId('checkIn'))
      .slice(0, UPCOMING_LIMIT);
    const departures = guestStays
      .filter((stay) => stay.checkOut >= today && stay.checkOut <= week)
      .sort(byDateThenId('checkOut'))
      .slice(0, UPCOMING_LIMIT);
    const conflictIds = await this.conflictsService.openConflictIdsByReservation(
      organizationId,
      [...arrivals, ...departures].map((reservation) => reservation._id),
    );
    const toDto = (reservation: ReservationRecord) =>
      // Echoes were filtered out above, so none of these is a copy.
      toReservationDto(reservation, conflictIds.get(reservation._id.toHexString()) ?? [], false);
    return {
      today,
      properties: propertyCounts(statusRows),
      // Same reading as the connection list: paused and stale are derived at read time.
      connections: connectionCounts(connections.map((c) => effectiveHealth(c, now))),
      upcomingArrivals: arrivals.map(toDto),
      upcomingDepartures: departures.map(toDto),
      inHouseTonight: guestStays.filter((stay) => stay.checkIn <= today && stay.checkOut > today)
        .length,
      occupancyNext30: occupancy(
        entries.map((entry) => ({
          propertyId: entry.propertyId.toHexString(),
          kind: entry.kind,
          checkIn: entry.checkIn,
          checkOut: entry.checkOut,
        })),
        propertyIds.map((id) => id.toHexString()),
        today,
      ),
      alerts: { ...alertCounts, latest: latestAlerts },
      conflicts: { open: openConflicts },
      compliance: complianceCounts(statuses),
      recentActivity,
    };
  }

  /** Live entries of the properties overlapping [from, to), without echoes of our export feeds. */
  private async liveEntries(
    organizationId: Types.ObjectId,
    propertyIds: Types.ObjectId[],
    from: IsoDate,
    to: IsoDate,
    now: Date,
  ): Promise<ReservationRecord[]> {
    const [entries, feeds] = await Promise.all([
      this.reservations
        .find({
          organizationId,
          propertyId: { $in: propertyIds },
          status: { $in: [...LIVE] },
          checkIn: { $lt: to },
          checkOut: { $gt: from },
        })
        .lean<ReservationRecord[]>(),
      this.exportFeeds
        .find(
          { organizationId, propertyId: { $in: propertyIds }, ...echoingFeeds(now) },
          EXPORTED_FEED_FIELDS,
        )
        .lean<ExportedFeedRecord[]>(),
    ]);
    const echoes = findEchoes(entries, feeds);
    return entries.filter((entry) => !echoes.has(entry._id.toHexString()));
  }
}
