import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  API_BASE_PATH,
  type ExportDestination,
  hasPermission,
  type ExportFeed as ExportFeedDto,
} from '@stayledger/contracts';
import type { Model, Types } from 'mongoose';
import { ActivityService } from '../../activity/activity.service.js';
import { CryptoService } from '../../common/crypto/crypto.service.js';
import type { DomainEvents } from '../../common/events/domain-events.js';
import { EventBus } from '../../common/events/event-bus.js';
import { AppException } from '../../common/http/app-exception.js';
import type { TenantContext } from '../../common/http/request-context.js';
import { toObjectId } from '../../common/mongo/object-id.js';
import { Clock } from '../../common/time/clock.js';
import { AppConfig } from '../../config/app-config.js';
import type { PropertyRecord } from '../../properties/property.schema.js';
import { scoped } from '../../tenancy/tenant-scope.js';
import { asObjectId, ChannelProperties, isDuplicateKeyError } from '../channel-properties.js';
import { destinationName } from '../channel-text.js';
import { ACTIVE_FEED, ExportFeed, type ExportFeedRecord } from '../schemas/export-feed.schema.js';
import type {
  CreateExportFeedDto,
  ExportFeedListQueryDto,
  UpdateExportFeedDto,
} from './export-feed.dto.js';
import { toExportFeedDto } from './export-feed.presenter.js';

type ChangeCause = DomainEvents['reservations.changed']['cause'];

/**
 * Export feeds: one secret calendar URL per property and destination
 * platform. Tokens are stored hashed (for lookup) and encrypted (so members
 * can copy the URL again); regenerating revokes the old URL. Deleting retires
 * a feed: every method here only sees active feeds.
 */
@Injectable()
export class ExportFeedsService {
  private readonly feedBaseUrl: string;

  constructor(
    @InjectModel(ExportFeed.name) private readonly feeds: Model<ExportFeed>,
    private readonly properties: ChannelProperties,
    private readonly crypto: CryptoService,
    private readonly activity: ActivityService,
    private readonly events: EventBus,
    private readonly clock: Clock,
    config: AppConfig,
  ) {
    this.feedBaseUrl = `${config.get('PUBLIC_API_URL').replace(/\/+$/, '')}${API_BASE_PATH}/feeds/`;
  }

  async list(tenant: TenantContext, query: ExportFeedListQueryDto): Promise<ExportFeedDto[]> {
    const records = await this.feeds
      .find(
        scoped(tenant, {
          ...ACTIVE_FEED,
          ...(query.propertyId ? { propertyId: toObjectId(query.propertyId) } : {}),
        }),
      )
      .sort({ createdAt: 1 })
      .lean<ExportFeedRecord[]>();
    return records.map((record) => this.toDto(record, canSeeUrl(tenant)));
  }

  async create(tenant: TenantContext, dto: CreateExportFeedDto): Promise<ExportFeedDto> {
    const property = await this.properties.activeNonDemo(
      tenant.organizationObjectId,
      dto.propertyId,
    );
    const record = await this.insert(
      tenant.organizationObjectId,
      property,
      dto.destination,
      dto.includeBlocks ?? true,
      false,
    );
    await this.activity.byMember(tenant, {
      type: 'export_feed.created',
      summary: `Export calendar for ${destinationName(dto.destination)} created for ${property.name}`,
      propertyId: property._id,
      entity: { type: 'export_feed', id: record._id },
    });
    await this.publishChange(tenant.organizationId, property._id, 'manual');
    return this.toDto(record, canSeeUrl(tenant));
  }

  /**
   * Demo-workspace loader: an export feed flagged as demo data. Idempotent per
   * property and destination.
   */
  async createDemoFeed(
    organizationId: Types.ObjectId | string,
    propertyId: Types.ObjectId | string,
    destination: ExportDestination,
  ): Promise<ExportFeedDto> {
    const orgId = asObjectId(organizationId);
    const property = await this.properties.active(orgId, propertyId);
    const existing = await this.feeds
      .findOne({ organizationId: orgId, propertyId: property._id, destination, ...ACTIVE_FEED })
      .lean<ExportFeedRecord>();
    if (existing) return this.toDto(existing, true);
    const record = await this.insert(orgId, property, destination, true, true);
    await this.publishChange(orgId.toHexString(), property._id, 'demo');
    return this.toDto(record, true);
  }

  async update(
    tenant: TenantContext,
    feedId: string,
    dto: UpdateExportFeedDto,
  ): Promise<ExportFeedDto> {
    const current = await this.findScoped(tenant, feedId);
    if (dto.includeBlocks === undefined || dto.includeBlocks === current.includeBlocks)
      return this.toDto(current, canSeeUrl(tenant));
    const updated = await this.feeds
      .findOneAndUpdate(
        scoped(tenant, { _id: current._id, ...ACTIVE_FEED }),
        { $set: { includeBlocks: dto.includeBlocks } },
        { returnDocument: 'after' },
      )
      .lean<ExportFeedRecord>();
    if (!updated) throw AppException.notFound('Export feed');
    // Whether blocks are published decides which imported dates can be echoes of this feed.
    await this.publishChange(tenant.organizationId, updated.propertyId, 'manual');
    return this.toDto(updated, canSeeUrl(tenant));
  }

  /** Issues a new secret URL; the previous one stops working immediately. */
  async regenerate(tenant: TenantContext, feedId: string): Promise<ExportFeedDto> {
    const current = await this.findScoped(tenant, feedId);
    const updated = await this.feeds
      .findOneAndUpdate(
        scoped(tenant, { _id: current._id, ...ACTIVE_FEED }),
        {
          $set: {
            ...this.newToken(tenant.organizationObjectId),
            lastAccessedAt: null,
            accessCount: 0,
          },
        },
        { returnDocument: 'after' },
      )
      .lean<ExportFeedRecord>();
    if (!updated) throw AppException.notFound('Export feed');
    await this.activity.byMember(tenant, {
      type: 'export_feed.regenerated',
      summary: `Export calendar link for ${destinationName(current.destination)} regenerated for ${await this.properties.name(current.organizationId, current.propertyId)}`,
      propertyId: current.propertyId,
      entity: { type: 'export_feed', id: current._id },
    });
    return this.toDto(updated, canSeeUrl(tenant));
  }

  /**
   * Retires the feed: its URL stops working and it leaves the list at once,
   * but the platform keeps the copies of our events it imported until it
   * notices, so echo detection still counts the feed for a grace period (see
   * `RETIRED_FEED_GRACE_SECONDS`). The document expires afterwards (TTL index).
   */
  async remove(tenant: TenantContext, feedId: string): Promise<void> {
    const current = await this.findScoped(tenant, feedId);
    const retired = await this.feeds.updateOne(
      scoped(tenant, { _id: current._id, ...ACTIVE_FEED }),
      { $set: { retiredAt: this.clock.now() } },
    );
    // Retired concurrently by another request, which reported it.
    if (!retired.modifiedCount) throw AppException.notFound('Export feed');
    await this.activity.byMember(tenant, {
      type: 'export_feed.deleted',
      summary: `Export calendar for ${destinationName(current.destination)} removed from ${await this.properties.name(current.organizationId, current.propertyId)}`,
      propertyId: current.propertyId,
      entity: { type: 'export_feed', id: current._id },
    });
    await this.publishChange(tenant.organizationId, current.propertyId, 'manual');
  }

  private async insert(
    organizationId: Types.ObjectId,
    property: PropertyRecord,
    destination: ExportDestination,
    includeBlocks: boolean,
    isDemo: boolean,
  ): Promise<ExportFeedRecord> {
    const duplicate = AppException.conflict(
      `${property.name} already has an export calendar for ${destinationName(destination)}.`,
    );
    if (
      await this.feeds.exists({
        organizationId,
        propertyId: property._id,
        destination,
        ...ACTIVE_FEED,
      })
    )
      throw duplicate;
    try {
      const created = await this.feeds.create({
        organizationId,
        propertyId: property._id,
        destination,
        includeBlocks,
        isDemo,
        ...this.newToken(organizationId),
      });
      return created.toObject<ExportFeedRecord>();
    } catch (error) {
      if (isDuplicateKeyError(error)) throw duplicate;
      throw error;
    }
  }

  private newToken(organizationId: Types.ObjectId): { tokenHash: string; tokenEncrypted: string } {
    const token = this.crypto.token(32);
    return {
      tokenHash: this.crypto.hashToken(token),
      tokenEncrypted: this.crypto.encrypt(token, organizationId.toHexString()),
    };
  }

  /**
   * Echo detection (conflicts and night counts) depends on which destinations
   * have a feed and whether it publishes blocks.
   */
  private publishChange(
    organizationId: string,
    propertyId: Types.ObjectId,
    cause: ChangeCause,
  ): Promise<void> {
    return this.events.publish('reservations.changed', {
      organizationId,
      propertyIds: [propertyId.toHexString()],
      cause,
    });
  }

  private async findScoped(tenant: TenantContext, feedId: string): Promise<ExportFeedRecord> {
    const record = await this.feeds
      .findOne(scoped(tenant, { _id: toObjectId(feedId), ...ACTIVE_FEED }))
      .lean<ExportFeedRecord>();
    if (!record) throw AppException.notFound('Export feed');
    return record;
  }

  /** `revealUrl` decides whether the secret URL is decrypted and returned. */
  private toDto(record: ExportFeedRecord, revealUrl: boolean): ExportFeedDto {
    if (!revealUrl) return toExportFeedDto(record, null);
    const token = this.crypto.decrypt(record.tokenEncrypted, record.organizationId.toHexString());
    return toExportFeedDto(record, `${this.feedBaseUrl}${token}.ics`);
  }
}

/** The URL is a bearer secret: only members who manage calendars see it. */
function canSeeUrl(tenant: TenantContext): boolean {
  return hasPermission(tenant.role, 'channels:write');
}
