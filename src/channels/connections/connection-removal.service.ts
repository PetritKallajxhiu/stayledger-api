import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { todayIn } from '@stayledger/contracts';
import type { Model } from 'mongoose';
import { ActivityService } from '../../activity/activity.service.js';
import { AlertsService } from '../../alerts/alerts.service.js';
import { EventBus } from '../../common/events/event-bus.js';
import { AppException } from '../../common/http/app-exception.js';
import type { TenantContext } from '../../common/http/request-context.js';
import { toObjectId } from '../../common/mongo/object-id.js';
import { Clock } from '../../common/time/clock.js';
import { Reservation } from '../../reservations/reservation.schema.js';
import { scoped } from '../../tenancy/tenant-scope.js';
import { ChannelProperties } from '../channel-properties.js';
import { calendarSubject, feedAlertKey } from '../channel-text.js';
import { ChannelConnection, type ChannelConnectionRecord } from '../schemas/connection.schema.js';
import { SyncLeases } from '../sync/sync-leases.js';

/**
 * Disconnecting a feed. Upcoming imported entries go with it; past ones are
 * kept (detached from the connection) so night counts stay complete.
 */
@Injectable()
export class ConnectionRemovalService {
  constructor(
    @InjectModel(ChannelConnection.name)
    private readonly connections: Model<ChannelConnection>,
    @InjectModel(Reservation.name) private readonly reservations: Model<Reservation>,
    private readonly properties: ChannelProperties,
    private readonly leases: SyncLeases,
    private readonly alerts: AlertsService,
    private readonly activity: ActivityService,
    private readonly events: EventBus,
    private readonly clock: Clock,
  ) {}

  async remove(tenant: TenantContext, connectionId: string): Promise<void> {
    const current = await this.connections
      .findOne(scoped(tenant, { _id: toObjectId(connectionId) }))
      .lean<ChannelConnectionRecord>();
    if (!current) throw AppException.notFound('Calendar connection');
    // Holding the lease keeps a concurrent sync from re-importing entries mid-removal.
    await this.leases.claim(current._id, { manual: false });

    const property = await this.properties.find(tenant.organizationObjectId, current.propertyId);
    const today = todayIn(property?.timezone ?? 'UTC', this.clock.now());
    const imported = {
      organizationId: tenant.organizationObjectId,
      connectionId: current._id,
      externalUid: { $type: 'string' as const },
    };
    await this.reservations.deleteMany({ ...imported, checkOut: { $gt: today } });
    await this.reservations.updateMany(imported, {
      $set: { connectionId: null, externalUid: null },
    });
    await this.connections.deleteOne(scoped(tenant, { _id: current._id }));

    const id = current._id.toHexString();
    const propertyId = current.propertyId.toHexString();
    await this.alerts.resolvePrefix(tenant.organizationObjectId, feedAlertKey.failing(id));
    await this.alerts.resolvePrefix(tenant.organizationObjectId, feedAlertKey.suspicious(id));
    await this.events.publish('connection.removed', {
      organizationId: tenant.organizationId,
      connectionId: id,
      propertyId,
    });
    await this.events.publish('reservations.changed', {
      organizationId: tenant.organizationId,
      propertyIds: [propertyId],
      cause: 'connection_removed',
    });
    await this.activity.byMember(tenant, {
      type: 'connection.deleted',
      summary: `${calendarSubject(current.channel, property?.name ?? 'a removed property')} disconnected`,
      propertyId: current.propertyId,
      entity: { type: 'connection', id: current._id },
    });
  }
}
