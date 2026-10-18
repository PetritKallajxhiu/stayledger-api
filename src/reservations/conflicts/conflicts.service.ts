import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Conflict as ConflictDto, IsoDate, Paginated } from '@stayledger/contracts';
import type { Model, Types } from 'mongoose';
import { ActivityService } from '../../activity/activity.service.js';
import { AlertsService } from '../../alerts/alerts.service.js';
import { AppException } from '../../common/http/app-exception.js';
import { pageWindow, toPage } from '../../common/http/pagination.js';
import type { TenantContext } from '../../common/http/request-context.js';
import { toObjectId } from '../../common/mongo/object-id.js';
import { Clock } from '../../common/time/clock.js';
import { PropertiesService } from '../../properties/properties.service.js';
import { scoped } from '../../tenancy/tenant-scope.js';
import { Conflict, type ConflictRecord } from '../conflict.schema.js';
import { conflictActivitySummary, conflictAlertKey } from './conflict-messages.js';
import { toConflictDto } from './conflict.presenter.js';
import type { ConflictListQueryDto } from './dto.js';

/** Reading conflicts and acting on them. Detection lives in `ConflictDetectionService`. */
@Injectable()
export class ConflictsService {
  constructor(
    @InjectModel(Conflict.name) private readonly conflicts: Model<Conflict>,
    private readonly properties: PropertiesService,
    private readonly alerts: AlertsService,
    private readonly activity: ActivityService,
    private readonly clock: Clock,
  ) {}

  /** Newest first; without a status filter, open conflicts come before the rest. */
  async list(tenant: TenantContext, query: ConflictListQueryDto): Promise<Paginated<ConflictDto>> {
    const window = pageWindow(query);
    const filter = scoped(tenant, {
      ...(query.status ? { status: query.status } : {}),
      ...(query.propertyId ? { propertyId: toObjectId(query.propertyId) } : {}),
    });
    const [items, total] = await Promise.all([
      this.conflicts.aggregate<ConflictRecord>([
        { $match: filter },
        { $addFields: { openFirst: { $cond: [{ $eq: ['$status', 'open'] }, 0, 1] } } },
        { $sort: { openFirst: 1, detectedAt: -1, _id: -1 } },
        { $skip: window.skip },
        { $limit: window.pageSize },
        { $project: { openFirst: 0 } },
      ]),
      this.conflicts.countDocuments(filter),
    ]);
    return toPage(items.map(toConflictDto), total, window);
  }

  /**
   * Marks an open conflict as handled (e.g. the host knows it is fine) and
   * resolves its alert. It stays dismissed while the overlap persists.
   */
  async dismiss(tenant: TenantContext, conflictId: string): Promise<ConflictDto> {
    const dismissed = await this.conflicts
      .findOneAndUpdate(
        scoped(tenant, { _id: toObjectId(conflictId), status: 'open' }),
        { $set: { status: 'dismissed', resolvedAt: this.clock.now() } },
        { returnDocument: 'after' },
      )
      .lean<ConflictRecord>();
    if (!dismissed) {
      const current = await this.conflicts
        .findOne(scoped(tenant, { _id: toObjectId(conflictId) }))
        .lean<ConflictRecord>();
      if (!current) throw AppException.notFound('Conflict');
      if (current.status === 'resolved') {
        throw AppException.conflict('This conflict is already resolved.');
      }
      return toConflictDto(current);
    }
    await this.alerts.resolve(tenant.organizationObjectId, conflictAlertKey(conflictId));
    const property = await this.properties.findRecord(
      tenant.organizationObjectId,
      dismissed.propertyId,
    );
    await this.activity.byMember(tenant, {
      type: 'conflict.resolved',
      summary: conflictActivitySummary('dismissed', dismissed, property?.name ?? 'a property'),
      propertyId: dismissed.propertyId,
      entity: { type: 'conflict', id: dismissed._id },
    });
    return toConflictDto(dismissed);
  }

  /** Open conflict ids per entry id, for `Reservation.openConflictIds`; one query per batch. */
  async openConflictIdsByReservation(
    organizationId: Types.ObjectId,
    reservationIds: readonly Types.ObjectId[],
  ): Promise<Map<string, string[]>> {
    const byReservation = new Map<string, string[]>();
    if (!reservationIds.length) return byReservation;
    const conflicts = await this.conflicts
      .find({ organizationId, status: 'open', reservationIds: { $in: reservationIds } })
      .select({ reservationIds: 1 })
      .lean<Pick<ConflictRecord, '_id' | 'reservationIds'>[]>();
    for (const conflict of conflicts) {
      for (const reservationId of conflict.reservationIds) {
        const key = reservationId.toHexString();
        byReservation.set(key, [...(byReservation.get(key) ?? []), conflict._id.toHexString()]);
      }
    }
    return byReservation;
  }

  /** Open conflicts of these properties whose overlap intersects [from, to). */
  async openInRange(
    organizationId: Types.ObjectId,
    propertyIds: readonly Types.ObjectId[],
    from: IsoDate,
    to: IsoDate,
  ): Promise<ConflictDto[]> {
    const conflicts = await this.conflicts
      .find({
        organizationId,
        status: 'open',
        propertyId: { $in: propertyIds },
        overlapStart: { $lt: to },
        overlapEnd: { $gt: from },
      })
      .sort({ overlapStart: 1, _id: 1 })
      .lean<ConflictRecord[]>();
    return conflicts.map(toConflictDto);
  }
}
