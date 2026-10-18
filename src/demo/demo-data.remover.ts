import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { Alert } from '../alerts/alert.schema.js';
import { ChannelConnection } from '../channels/schemas/connection.schema.js';
import { ExportFeed } from '../channels/schemas/export-feed.schema.js';
import { SyncRun } from '../channels/schemas/sync-run.schema.js';
import { PropertyCompliance } from '../compliance/property-compliance.schema.js';
import { Property } from '../properties/property.schema.js';
import { Conflict } from '../reservations/conflict.schema.js';
import { Reservation } from '../reservations/reservation.schema.js';

/**
 * Deletes demo properties and everything that hangs off them. Real data is
 * untouched: every delete is restricted to the organization and to the ids of
 * properties flagged `isDemo`. Dependants go first and the properties last,
 * so an interrupted run can simply be repeated.
 */
@Injectable()
export class DemoDataRemover {
  constructor(
    @InjectModel(Property.name) private readonly properties: Model<Property>,
    @InjectModel(ChannelConnection.name) private readonly connections: Model<ChannelConnection>,
    @InjectModel(SyncRun.name) private readonly syncRuns: Model<SyncRun>,
    @InjectModel(ExportFeed.name) private readonly exportFeeds: Model<ExportFeed>,
    @InjectModel(Reservation.name) private readonly reservations: Model<Reservation>,
    @InjectModel(Conflict.name) private readonly conflicts: Model<Conflict>,
    @InjectModel(PropertyCompliance.name) private readonly compliance: Model<PropertyCompliance>,
    @InjectModel(Alert.name) private readonly alerts: Model<Alert>,
  ) {}

  /** Returns the number of demo properties removed. */
  async purge(organizationId: Types.ObjectId): Promise<number> {
    const demo = await this.properties
      .find({ organizationId, isDemo: true }, { _id: 1 })
      .lean<{ _id: Types.ObjectId }[]>();
    if (!demo.length) return 0;
    const propertyIds = demo.map((property) => property._id);
    const ofDemoProperties = { organizationId, propertyId: { $in: propertyIds } };
    const connectionIds = (
      await this.connections.find(ofDemoProperties, { _id: 1 }).lean<{ _id: Types.ObjectId }[]>()
    ).map((connection) => connection._id);

    await Promise.all([
      this.alerts.deleteMany({
        organizationId,
        $or: [{ propertyId: { $in: propertyIds } }, { connectionId: { $in: connectionIds } }],
      }),
      this.syncRuns.deleteMany(ofDemoProperties),
      this.exportFeeds.deleteMany(ofDemoProperties),
      this.reservations.deleteMany(ofDemoProperties),
      this.conflicts.deleteMany(ofDemoProperties),
      this.compliance.deleteMany(ofDemoProperties),
    ]);
    await this.connections.deleteMany(ofDemoProperties);
    await this.properties.deleteMany({ organizationId, _id: { $in: propertyIds }, isDemo: true });
    return propertyIds.length;
  }
}
