import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type {
  ActivityEvent as ActivityEventDto,
  ActivityListQuery,
  ActivityType,
  Paginated,
} from '@stayledger/contracts';
import type { Model, Types } from 'mongoose';
import { pageWindow, toPage } from '../common/http/pagination.js';
import type { TenantContext } from '../common/http/request-context.js';
import { toObjectId } from '../common/mongo/object-id.js';
import { scoped } from '../tenancy/tenant-scope.js';
import { ActivityEvent, type ActivityEventRecord } from './activity.schema.js';

export type ActivityEntityType = NonNullable<ActivityEventDto['entity']>['type'];

export interface RecordActivity {
  organizationId: Types.ObjectId;
  type: ActivityType;
  /** Omit for system actions (sync, scheduled jobs). */
  actor?: { id: string; name: string };
  summary: string;
  propertyId?: Types.ObjectId | string | null;
  entity?: { type: ActivityEntityType; id: Types.ObjectId | string };
}

function asObjectId(value: Types.ObjectId | string): Types.ObjectId {
  return typeof value === 'string' ? toObjectId(value) : value;
}

/** Records and lists the organization's activity trail. */
@Injectable()
export class ActivityService {
  constructor(@InjectModel(ActivityEvent.name) private readonly events: Model<ActivityEvent>) {}

  /** Convenience for user-initiated actions inside a tenant request. */
  byMember(
    tenant: TenantContext,
    entry: Omit<RecordActivity, 'organizationId' | 'actor'>,
  ): Promise<void> {
    return this.record({
      ...entry,
      organizationId: tenant.organizationObjectId,
      actor: { id: tenant.userId, name: tenant.userName },
    });
  }

  async record(entry: RecordActivity): Promise<void> {
    await this.events.create({
      organizationId: entry.organizationId,
      type: entry.type,
      actor: entry.actor
        ? { type: 'user', id: toObjectId(entry.actor.id), name: entry.actor.name }
        : { type: 'system', id: null, name: null },
      summary: entry.summary.slice(0, 500),
      propertyId: entry.propertyId ? asObjectId(entry.propertyId) : null,
      entity: entry.entity ? { type: entry.entity.type, id: asObjectId(entry.entity.id) } : null,
    });
  }

  async list(
    tenant: TenantContext,
    query: ActivityListQuery,
  ): Promise<Paginated<ActivityEventDto>> {
    const window = pageWindow(query);
    const filter = scoped(
      tenant,
      query.propertyId ? { propertyId: toObjectId(query.propertyId) } : {},
    );
    const [items, total] = await Promise.all([
      this.events
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(window.skip)
        .limit(window.pageSize)
        .lean<ActivityEventRecord[]>(),
      this.events.countDocuments(filter),
    ]);
    return toPage(items.map(toActivityDto), total, window);
  }

  async latest(organizationId: Types.ObjectId, limit: number): Promise<ActivityEventDto[]> {
    const items = await this.events
      .find({ organizationId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean<ActivityEventRecord[]>();
    return items.map(toActivityDto);
  }
}

export function toActivityDto(event: ActivityEventRecord): ActivityEventDto {
  return {
    id: event._id.toHexString(),
    type: event.type,
    actor:
      event.actor.type === 'user'
        ? { type: 'user', id: event.actor.id?.toHexString(), name: event.actor.name ?? undefined }
        : { type: 'system' },
    summary: event.summary,
    propertyId: event.propertyId?.toHexString() ?? null,
    entity: event.entity
      ? { type: event.entity.type as ActivityEntityType, id: event.entity.id.toHexString() }
      : null,
    createdAt: event.createdAt.toISOString(),
  };
}
