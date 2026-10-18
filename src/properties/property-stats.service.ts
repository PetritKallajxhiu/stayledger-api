import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type ConnectionHealth, type IsoDate, todayIn } from '@stayledger/contracts';
import type { Model, Types } from 'mongoose';
import {
  ChannelConnection,
  type ChannelConnectionRecord,
} from '../channels/schemas/connection.schema.js';
import { echoingFeeds, ExportFeed } from '../channels/schemas/export-feed.schema.js';
import { effectiveHealth } from '../channels/sync/sync-policy.js';
import { Clock } from '../common/time/clock.js';
import { ComplianceLevels } from '../compliance/compliance-ports.js';
import { Conflict } from '../reservations/conflict.schema.js';
import {
  DETECTION_FIELDS,
  type DetectionRecord,
  EXPORTED_FEED_FIELDS,
  type ExportedFeedRecord,
  findEchoes,
} from '../reservations/conflicts/echoes.js';
import { Reservation } from '../reservations/reservation.schema.js';
import { EMPTY_PROPERTY_STATS, type PropertyStats } from './property.presenter.js';
import type { PropertyRecord } from './property.schema.js';
import { worstHealth } from './sync-health.js';

interface CountRow {
  _id: Types.ObjectId;
  count: number;
}

type ConnectionRow = Pick<
  ChannelConnectionRecord,
  'propertyId' | 'health' | 'paused' | 'lastSuccessAt'
>;

function byPropertyId<T extends { _id: Types.ObjectId }>(rows: T[]): Map<string, T> {
  return new Map(rows.map((row) => [row._id.toHexString(), row]));
}

/**
 * Aggregates shown on property cards. Every figure is computed for a whole
 * page of properties with one query per source, never one query per property.
 * Platforms echoing our export feeds are not upcoming reservations.
 */
@Injectable()
export class PropertyStatsService {
  constructor(
    @InjectModel(ChannelConnection.name) private readonly connections: Model<ChannelConnection>,
    @InjectModel(Reservation.name) private readonly reservations: Model<Reservation>,
    @InjectModel(Conflict.name) private readonly conflicts: Model<Conflict>,
    @InjectModel(ExportFeed.name) private readonly exportFeeds: Model<ExportFeed>,
    private readonly compliance: ComplianceLevels,
    private readonly clock: Clock,
  ) {}

  async forProperties(
    organizationId: Types.ObjectId,
    properties: readonly Pick<PropertyRecord, '_id' | 'timezone'>[],
  ): Promise<Map<string, PropertyStats>> {
    if (!properties.length) return new Map();
    const propertyIds = properties.map((property) => property._id);
    const now = this.clock.now();
    const [connections, upcoming, feeds, conflicts, levels] = await Promise.all([
      this.connections
        .find(
          { organizationId, propertyId: { $in: propertyIds } },
          { propertyId: 1, health: 1, paused: 1, lastSuccessAt: 1 },
        )
        .lean<ConnectionRow[]>(),
      // Every live upcoming entry: blocks too, as they tell echoes of our export feeds apart.
      this.reservations
        .find(
          {
            organizationId,
            status: { $in: ['confirmed', 'tentative'] },
            $or: this.upcomingClauses(properties, now),
          },
          DETECTION_FIELDS,
        )
        .lean<DetectionRecord[]>(),
      this.exportFeeds
        .find(
          { organizationId, propertyId: { $in: propertyIds }, ...echoingFeeds(now) },
          EXPORTED_FEED_FIELDS,
        )
        .lean<ExportedFeedRecord[]>(),
      this.conflicts.aggregate<CountRow>([
        { $match: { organizationId, status: 'open', propertyId: { $in: propertyIds } } },
        { $group: { _id: '$propertyId', count: { $sum: 1 } } },
      ]),
      this.compliance.levels(organizationId, propertyIds),
    ]);

    // Health as members see it everywhere else: paused and stale are derived at read time.
    const healthsById = new Map<string, ConnectionHealth[]>();
    for (const connection of connections) {
      const id = connection.propertyId.toHexString();
      healthsById.set(id, [...(healthsById.get(id) ?? []), effectiveHealth(connection, now)]);
    }
    const echoes = findEchoes(upcoming, feeds);
    const upcomingById = new Map<string, number>();
    for (const entry of upcoming) {
      if (entry.kind !== 'reservation' || echoes.has(entry._id.toHexString())) continue;
      const id = entry.propertyId.toHexString();
      upcomingById.set(id, (upcomingById.get(id) ?? 0) + 1);
    }
    const conflictsById = byPropertyId(conflicts);
    return new Map(
      propertyIds.map((propertyId) => {
        const id = propertyId.toHexString();
        const healths = healthsById.get(id) ?? [];
        const stats: PropertyStats = {
          connections: healths.length,
          syncHealth: worstHealth(healths),
          upcomingReservations: upcomingById.get(id) ?? 0,
          openConflicts: conflictsById.get(id)?.count ?? 0,
          complianceLevel: levels.get(id) ?? EMPTY_PROPERTY_STATS.complianceLevel,
        };
        return [id, stats];
      }),
    );
  }

  /**
   * "Upcoming" means checking out after today in each property's own time zone,
   * so properties are grouped by their local date (at most a few distinct days).
   */
  private upcomingClauses(
    properties: readonly Pick<PropertyRecord, '_id' | 'timezone'>[],
    now: Date,
  ) {
    const idsByToday = new Map<IsoDate, Types.ObjectId[]>();
    for (const property of properties) {
      const today = todayIn(property.timezone, now);
      idsByToday.set(today, [...(idsByToday.get(today) ?? []), property._id]);
    }
    return [...idsByToday].map(([today, ids]) => ({
      propertyId: { $in: ids },
      checkOut: { $gt: today },
    }));
  }
}
