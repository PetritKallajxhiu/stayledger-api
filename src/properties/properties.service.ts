import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type {
  Paginated,
  Property as PropertyDto,
  PropertySort,
  PropertyStatus,
} from '@stayledger/contracts';
import type { Model, SortOrder, Types } from 'mongoose';
import { ActivityService } from '../activity/activity.service.js';
import { AppException } from '../common/http/app-exception.js';
import { escapeRegex, pageWindow, toPage } from '../common/http/pagination.js';
import type { TenantContext } from '../common/http/request-context.js';
import { EventBus } from '../common/events/event-bus.js';
import { isObjectIdString, toObjectId } from '../common/mongo/object-id.js';
import { Clock } from '../common/time/clock.js';
import { EntitlementsService } from '../organizations/entitlements.service.js';
import { scoped } from '../tenancy/tenant-scope.js';
import type {
  CreatePropertyDto,
  PropertyAddressDto,
  PropertyListQueryDto,
  UpdatePropertyDto,
} from './dto.js';
import { pickPropertyColor } from './property-colors.js';
import { PropertyStatsService } from './property-stats.service.js';
import { toPropertyDto, EMPTY_PROPERTY_STATS } from './property.presenter.js';
import { Property, type PropertyAddress, type PropertyRecord } from './property.schema.js';

type Tenant = Pick<TenantContext, 'organizationObjectId'>;
type PropertyChanges = Partial<
  Pick<
    Property,
    'name' | 'nickname' | 'address' | 'timezone' | 'unitType' | 'bedrooms' | 'maxGuests' | 'color'
  >
>;

/** Case-insensitive ordering of property names ("beach hut" sorts before "Canal House"). */
const NAME_COLLATION = { locale: 'en', strength: 2 } as const;

const SORTS: Readonly<Record<PropertySort, Record<string, SortOrder>>> = {
  name: { name: 1, _id: 1 },
  '-name': { name: -1, _id: -1 },
  createdAt: { createdAt: 1, _id: 1 },
  '-createdAt': { createdAt: -1, _id: -1 },
};

function toAddress(address: PropertyAddressDto): PropertyAddress {
  return {
    line1: address.line1 ?? null,
    city: address.city,
    region: address.region ?? null,
    postalCode: address.postalCode ?? null,
    country: address.country,
  };
}

function toChanges(dto: UpdatePropertyDto): PropertyChanges {
  const changes: PropertyChanges = {};
  if (dto.name !== undefined) changes.name = dto.name;
  if (dto.nickname !== undefined) changes.nickname = dto.nickname;
  if (dto.address !== undefined) changes.address = toAddress(dto.address);
  if (dto.timezone !== undefined) changes.timezone = dto.timezone;
  if (dto.unitType !== undefined) changes.unitType = dto.unitType;
  if (dto.bedrooms !== undefined) changes.bedrooms = dto.bedrooms;
  if (dto.maxGuests !== undefined) changes.maxGuests = dto.maxGuests;
  if (dto.color !== undefined) changes.color = dto.color;
  return changes;
}

/**
 * Properties of an organization. Besides the HTTP use cases it offers lookups
 * (`findRecord`, `requireRecord`, `requireActiveRecord`, ...) for modules that
 * attach data to a property.
 */
@Injectable()
export class PropertiesService {
  constructor(
    @InjectModel(Property.name) private readonly properties: Model<Property>,
    private readonly stats: PropertyStatsService,
    private readonly entitlements: EntitlementsService,
    private readonly activity: ActivityService,
    private readonly events: EventBus,
    private readonly clock: Clock,
  ) {}

  async list(tenant: TenantContext, query: PropertyListQueryDto): Promise<Paginated<PropertyDto>> {
    const window = pageWindow(query);
    const pattern = query.search ? new RegExp(escapeRegex(query.search), 'i') : null;
    const search = pattern
      ? { $or: [{ name: pattern }, { nickname: pattern }, { 'address.city': pattern }] }
      : {};
    const filter = scoped(tenant, { status: query.status ?? 'active', ...search });
    const [records, total] = await Promise.all([
      this.properties
        .find(filter)
        .collation(NAME_COLLATION)
        .sort(SORTS[query.sort ?? 'name'])
        .skip(window.skip)
        .limit(window.pageSize)
        .lean<PropertyRecord[]>(),
      this.properties.countDocuments(filter),
    ]);
    return toPage(await this.present(tenant.organizationObjectId, records), total, window);
  }

  async get(tenant: TenantContext, propertyId: string): Promise<PropertyDto> {
    return this.presentOne(tenant, await this.requireRecord(tenant, propertyId));
  }

  async create(tenant: TenantContext, dto: CreatePropertyDto): Promise<PropertyDto> {
    await this.entitlements.assertCanAddProperty(tenant.organizationObjectId);
    const created = await this.properties.create({
      organizationId: tenant.organizationObjectId,
      name: dto.name,
      nickname: dto.nickname ?? null,
      address: toAddress(dto.address),
      timezone: dto.timezone,
      unitType: dto.unitType,
      bedrooms: dto.bedrooms ?? null,
      maxGuests: dto.maxGuests ?? null,
      color: dto.color ?? (await this.nextColor(tenant)),
      status: 'active',
      archivedAt: null,
      isDemo: false,
    });
    const property = created.toObject<PropertyRecord>();
    await this.keepWithinPlan(tenant, () => this.properties.deleteOne({ _id: property._id }));
    await this.record(tenant, property, 'property.created', `Property ${property.name} added`);
    return this.presentOne(tenant, property);
  }

  async update(
    tenant: TenantContext,
    propertyId: string,
    dto: UpdatePropertyDto,
  ): Promise<PropertyDto> {
    const changes = toChanges(dto);
    if (!Object.keys(changes).length) return this.get(tenant, propertyId);
    const updated = await this.properties
      .findOneAndUpdate(
        scoped(tenant, { _id: toObjectId(propertyId) }),
        { $set: changes },
        { returnDocument: 'after', runValidators: true },
      )
      .lean<PropertyRecord>();
    if (!updated) throw AppException.notFound('Property');
    await this.record(tenant, updated, 'property.updated', `Property ${updated.name} updated`);
    return this.presentOne(tenant, updated);
  }

  /** Hides the property from calendars and lists; its history is kept. Idempotent. */
  async archive(tenant: TenantContext, propertyId: string): Promise<PropertyDto> {
    const archived = await this.transition(tenant, propertyId, 'active', {
      status: 'archived',
      archivedAt: this.clock.now(),
    });
    if (!archived) return this.get(tenant, propertyId);
    await this.record(tenant, archived, 'property.archived', `Property ${archived.name} archived`);
    await this.events.publish('property.archived', {
      organizationId: tenant.organizationId,
      propertyId: archived._id.toHexString(),
    });
    return this.presentOne(tenant, archived);
  }

  /** Makes an archived property active again, within the plan's property limit. Idempotent. */
  async restore(tenant: TenantContext, propertyId: string): Promise<PropertyDto> {
    const current = await this.requireRecord(tenant, propertyId);
    if (current.status === 'active') return this.presentOne(tenant, current);
    if (!current.isDemo) await this.entitlements.assertCanAddProperty(tenant.organizationObjectId);
    const restored = await this.transition(tenant, propertyId, 'archived', {
      status: 'active',
      archivedAt: null,
    });
    if (!restored) return this.get(tenant, propertyId);
    if (!restored.isDemo) {
      await this.keepWithinPlan(tenant, () =>
        this.transition(tenant, propertyId, 'active', {
          status: 'archived',
          archivedAt: current.archivedAt,
        }),
      );
    }
    await this.record(tenant, restored, 'property.restored', `Property ${restored.name} restored`);
    // Its stays count again: conflicts, night counts and feeds must be re-evaluated.
    await this.events.publish('reservations.changed', {
      organizationId: tenant.organizationId,
      propertyIds: [restored._id.toHexString()],
      cause: 'manual',
    });
    return this.presentOne(tenant, restored);
  }

  /* ------------------------------------------------------------------------ */
  /*  Lookups for other modules                                               */
  /* ------------------------------------------------------------------------ */

  /** The property if it belongs to the organization (any status), otherwise `null`. */
  findRecord(
    organizationId: Types.ObjectId,
    propertyId: Types.ObjectId | string,
  ): Promise<PropertyRecord | null> {
    if (typeof propertyId === 'string' && !isObjectIdString(propertyId)) {
      return Promise.resolve(null);
    }
    return this.properties
      .findOne({
        organizationId,
        _id: typeof propertyId === 'string' ? toObjectId(propertyId) : propertyId,
      })
      .lean<PropertyRecord>();
  }

  /** Properties of the organization among `propertyIds` (any status); unknown ids are skipped. */
  findRecords(
    organizationId: Types.ObjectId,
    propertyIds: readonly Types.ObjectId[],
  ): Promise<PropertyRecord[]> {
    return this.properties
      .find({ organizationId, _id: { $in: propertyIds } })
      .lean<PropertyRecord[]>();
  }

  /** Active properties sorted by name, optionally limited to `propertyIds`. */
  listActiveRecords(
    organizationId: Types.ObjectId,
    propertyIds?: readonly Types.ObjectId[],
  ): Promise<PropertyRecord[]> {
    return this.properties
      .find({
        organizationId,
        status: 'active',
        ...(propertyIds ? { _id: { $in: propertyIds } } : {}),
      })
      .collation(NAME_COLLATION)
      .sort({ name: 1, _id: 1 })
      .lean<PropertyRecord[]>();
  }

  /** The tenant's property (any status); 404 when it does not exist in this organization. */
  async requireRecord(tenant: Tenant, propertyId: string): Promise<PropertyRecord> {
    const property = await this.findRecord(tenant.organizationObjectId, propertyId);
    if (!property) throw AppException.notFound('Property');
    return property;
  }

  /**
   * The tenant's active property, for a request body that attaches something
   * to it. Answers 422 on `field` when the id is unknown or the property is archived.
   */
  async requireActiveRecord(
    tenant: Tenant,
    propertyId: string,
    field = 'propertyId',
  ): Promise<PropertyRecord> {
    const property = await this.findRecord(tenant.organizationObjectId, propertyId);
    if (!property) throw AppException.validation([{ field, message: 'Choose a property.' }]);
    if (property.status !== 'active') {
      throw AppException.validation([
        { field, message: 'This property is archived. Restore it first.' },
      ]);
    }
    return property;
  }

  /** Maps records to API objects with their stats, computed in batch. */
  async present(
    organizationId: Types.ObjectId,
    records: readonly PropertyRecord[],
  ): Promise<PropertyDto[]> {
    const stats = await this.stats.forProperties(organizationId, records);
    return records.map((record) =>
      toPropertyDto(record, stats.get(record._id.toHexString()) ?? EMPTY_PROPERTY_STATS),
    );
  }

  /* ------------------------------------------------------------------------ */

  private async presentOne(tenant: TenantContext, record: PropertyRecord): Promise<PropertyDto> {
    const stats = await this.stats.forProperties(tenant.organizationObjectId, [record]);
    return toPropertyDto(record, stats.get(record._id.toHexString()) ?? EMPTY_PROPERTY_STATS);
  }

  private async nextColor(tenant: TenantContext): Promise<string> {
    const active = await this.properties
      .find(scoped(tenant, { status: 'active' }))
      .select({ color: 1 })
      .lean<Pick<PropertyRecord, 'color'>[]>();
    return pickPropertyColor(active.map((property) => property.color));
  }

  /**
   * Checks the plan's property limit again once a property has become active:
   * concurrent requests can all pass the check made beforehand, so any that
   * took the count over the limit undo their change and fail.
   */
  private async keepWithinPlan(tenant: TenantContext, undo: () => Promise<unknown>): Promise<void> {
    try {
      await this.entitlements.assertWithinPropertyLimit(tenant.organizationObjectId);
    } catch (error) {
      await undo();
      throw error;
    }
  }

  /** Applies `changes` only if the property is still in `from`; `null` when it was not. */
  private async transition(
    tenant: TenantContext,
    propertyId: string,
    from: PropertyStatus,
    changes: Pick<Property, 'status' | 'archivedAt'>,
  ): Promise<PropertyRecord | null> {
    const updated = await this.properties
      .findOneAndUpdate(
        scoped(tenant, { _id: toObjectId(propertyId), status: from }),
        { $set: changes },
        { returnDocument: 'after' },
      )
      .lean<PropertyRecord>();
    if (!updated) await this.requireRecord(tenant, propertyId);
    return updated;
  }

  private record(
    tenant: TenantContext,
    property: PropertyRecord,
    type: 'property.created' | 'property.updated' | 'property.archived' | 'property.restored',
    summary: string,
  ): Promise<void> {
    return this.activity.byMember(tenant, {
      type,
      summary,
      propertyId: property._id,
      entity: { type: 'property', id: property._id },
    });
  }
}
