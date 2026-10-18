import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  CHANNEL_CATALOG,
  type ChannelConnection as ChannelConnectionDto,
  type ChannelKey,
  type SyncRun as SyncRunDto,
} from '@stayledger/contracts';
import type { Model, Types } from 'mongoose';
import { ActivityService } from '../../activity/activity.service.js';
import { AlertsService } from '../../alerts/alerts.service.js';
import { CryptoService } from '../../common/crypto/crypto.service.js';
import { EventBus } from '../../common/events/event-bus.js';
import { AppException } from '../../common/http/app-exception.js';
import type { TenantContext } from '../../common/http/request-context.js';
import { toObjectId } from '../../common/mongo/object-id.js';
import { Clock } from '../../common/time/clock.js';
import { AppConfig } from '../../config/app-config.js';
import { scoped } from '../../tenancy/tenant-scope.js';
import { asObjectId, ChannelProperties, isDuplicateKeyError } from '../channel-properties.js';
import { calendarSubject, feedAlertKey } from '../channel-text.js';
import { parseDemoUrl } from '../fetching/demo-feeds.js';
import { FeedUrlError, normalizeFeedUrl, urlHint } from '../fetching/feed-url.js';
import { ChannelConnection, type ChannelConnectionRecord } from '../schemas/connection.schema.js';
import { healthWhenResumed, SYNC_LEASE_MS } from '../sync/sync-policy.js';
import { SyncService } from '../sync/sync.service.js';
import { toConnectionDto } from './connection.presenter.js';
import type {
  ConnectionListQueryDto,
  CreateConnectionDto,
  UpdateConnectionDto,
} from './connection.dto.js';

const DUPLICATE_MESSAGE = 'This calendar is already connected to this property.';

interface NewConnection {
  organizationId: Types.ObjectId;
  propertyId: Types.ObjectId;
  channel: ChannelKey;
  label: string | null;
  url: string;
  urlHint: string;
  isDemo: boolean;
}

/** Calendar connections (iCal imports): create, read, update and manual sync. */
@Injectable()
export class ConnectionsService implements OnModuleInit {
  private readonly logger = new Logger(ConnectionsService.name);
  private readonly allowPrivate: boolean;

  constructor(
    @InjectModel(ChannelConnection.name)
    private readonly connections: Model<ChannelConnection>,
    private readonly properties: ChannelProperties,
    private readonly sync: SyncService,
    private readonly crypto: CryptoService,
    private readonly activity: ActivityService,
    private readonly alerts: AlertsService,
    private readonly events: EventBus,
    private readonly clock: Clock,
    config: AppConfig,
  ) {
    this.allowPrivate = config.get('FEED_FETCH_ALLOW_PRIVATE');
  }

  onModuleInit(): void {
    this.events.subscribe('property.archived', 'channels.pause-connections', (event) =>
      this.pauseForProperty(toObjectId(event.organizationId), toObjectId(event.propertyId)),
    );
  }

  async list(
    tenant: TenantContext,
    query: ConnectionListQueryDto,
  ): Promise<ChannelConnectionDto[]> {
    const records = await this.connections
      .find(scoped(tenant, query.propertyId ? { propertyId: toObjectId(query.propertyId) } : {}))
      .sort({ createdAt: 1 })
      .lean<ChannelConnectionRecord[]>();
    const now = this.clock.now();
    return records.map((record) => toConnectionDto(record, now));
  }

  async get(tenant: TenantContext, connectionId: string): Promise<ChannelConnectionDto> {
    return toConnectionDto(await this.findScoped(tenant, connectionId), this.clock.now());
  }

  /** Saves the connection and starts its first sync in the background. */
  async create(tenant: TenantContext, dto: CreateConnectionDto): Promise<ChannelConnectionDto> {
    const url = this.parseUrl(dto.url);
    const property = await this.properties.activeNonDemo(
      tenant.organizationObjectId,
      dto.propertyId,
    );
    const record = await this.insert({
      organizationId: tenant.organizationObjectId,
      propertyId: property._id,
      channel: dto.channel,
      label: dto.label ?? null,
      url: url.toString(),
      urlHint: urlHint(url),
      isDemo: false,
    });
    await this.activity.byMember(tenant, {
      type: 'connection.created',
      summary: `${CHANNEL_CATALOG[dto.channel].name} calendar connected to ${property.name}`,
      propertyId: property._id,
      entity: { type: 'connection', id: record._id },
    });
    this.startInitialSync(record._id);
    return toConnectionDto(record, this.clock.now());
  }

  /**
   * Demo-workspace loader: connects a generated `demo://<scenario>/<channel>`
   * feed to a property. Idempotent per property and URL. Does not sync; call
   * `SyncService.syncConnection(id, 'initial')` afterwards.
   */
  async createDemoConnection(
    organizationId: Types.ObjectId | string,
    propertyId: Types.ObjectId | string,
    channel: ChannelKey,
    demoUrl: string,
  ): Promise<ChannelConnectionDto> {
    const demo = parseDemoUrl(demoUrl);
    if (!demo || demo.channel !== channel) {
      throw new Error(`Unknown demo feed ${demoUrl} for channel ${channel}`);
    }
    const orgId = asObjectId(organizationId);
    const property = await this.properties.active(orgId, propertyId);
    const existing = await this.connections
      .findOne({
        organizationId: orgId,
        propertyId: property._id,
        urlFingerprint: this.crypto.fingerprint(demoUrl),
      })
      .lean<ChannelConnectionRecord>();
    const record =
      existing ??
      (await this.insert({
        organizationId: orgId,
        propertyId: property._id,
        channel,
        label: null,
        url: demoUrl,
        urlHint: demoUrl,
        isDemo: true,
      }));
    return toConnectionDto(record, this.clock.now());
  }

  async update(
    tenant: TenantContext,
    connectionId: string,
    dto: UpdateConnectionDto,
  ): Promise<ChannelConnectionDto> {
    const current = await this.findScoped(tenant, connectionId);
    const now = this.clock.now();
    const set: Partial<ChannelConnection> = {};
    const changes: string[] = [];

    if (dto.label !== undefined && dto.label !== current.label) {
      set.label = dto.label;
      changes.push('renamed');
    }
    const urlChanged = dto.url !== undefined && this.replaceUrl(tenant, current, dto.url, set);
    if (urlChanged) changes.push('link replaced');
    const paused = dto.paused ?? current.paused;
    const pausedChanged = paused !== current.paused;
    if (pausedChanged) {
      if (!paused) await this.properties.active(tenant.organizationObjectId, current.propertyId);
      set.paused = paused;
      changes.push(paused ? 'paused' : 'resumed');
    }
    if (urlChanged || pausedChanged) {
      set.health = paused ? 'paused' : urlChanged ? 'pending' : healthWhenResumed(current);
      if (!paused) set.nextSyncAt = now;
    }
    if (!changes.length) return toConnectionDto(current, now);
    if (urlChanged) await this.assertUnique(current, set.urlFingerprint);

    let updated: ChannelConnectionRecord | null;
    try {
      updated = await this.connections
        .findOneAndUpdate(
          scoped(tenant, { _id: current._id }),
          { $set: set },
          { returnDocument: 'after' },
        )
        .lean<ChannelConnectionRecord>();
    } catch (error) {
      if (isDuplicateKeyError(error)) throw AppException.conflict(DUPLICATE_MESSAGE);
      throw error;
    }
    if (!updated) throw AppException.notFound('Calendar connection');
    const property = await this.properties.name(current.organizationId, current.propertyId);
    await this.activity.byMember(tenant, {
      type: 'connection.updated',
      summary: `${calendarSubject(current.channel, property)} ${changes.join(', ')}`,
      propertyId: current.propertyId,
      entity: { type: 'connection', id: current._id },
    });
    return toConnectionDto(updated, now);
  }

  /** "Sync now": runs synchronously, subject to the manual-sync cooldown. */
  async syncNow(tenant: TenantContext, connectionId: string): Promise<SyncRunDto> {
    const current = await this.findScoped(tenant, connectionId);
    await this.properties.active(tenant.organizationObjectId, current.propertyId);
    return this.sync.syncConnection(connectionId, 'manual');
  }

  /**
   * Archived properties stop polling, and their feed alerts resolve like the
   * property's other alerts; members can resume after restoring the property.
   */
  async pauseForProperty(
    organizationId: Types.ObjectId,
    propertyId: Types.ObjectId,
  ): Promise<void> {
    await this.connections.updateMany(
      { organizationId, propertyId, paused: false },
      { $set: { paused: true, health: 'paused' } },
    );
    const connections = await this.connections
      .find({ organizationId, propertyId }, { _id: 1 })
      .lean<Pick<ChannelConnectionRecord, '_id'>[]>();
    for (const { _id } of connections) {
      await this.alerts.resolve(organizationId, feedAlertKey.failing(_id.toHexString()));
      await this.alerts.resolve(organizationId, feedAlertKey.suspicious(_id.toHexString()));
    }
  }

  private async findScoped(
    tenant: TenantContext,
    connectionId: string,
  ): Promise<ChannelConnectionRecord> {
    const record = await this.connections
      .findOne(scoped(tenant, { _id: toObjectId(connectionId) }))
      .lean<ChannelConnectionRecord>();
    if (!record) throw AppException.notFound('Calendar connection');
    return record;
  }

  private parseUrl(raw: string): URL {
    try {
      return normalizeFeedUrl(raw, { allowPrivate: this.allowPrivate });
    } catch (error) {
      if (error instanceof FeedUrlError)
        throw AppException.validation([{ field: 'url', message: error.message }]);
      throw error;
    }
  }

  /** Fills `set` with a new encrypted link and a reset sync state; false when the link is unchanged. */
  private replaceUrl(
    tenant: TenantContext,
    current: ChannelConnectionRecord,
    raw: string,
    set: Partial<ChannelConnection>,
  ): boolean {
    if (current.isDemo) throw AppException.conflict('Demo calendars cannot change their link.');
    const url = this.parseUrl(raw).toString();
    const fingerprint = this.crypto.fingerprint(url);
    if (fingerprint === current.urlFingerprint) return false;
    Object.assign(set, {
      urlEncrypted: this.crypto.encrypt(url, tenant.organizationId),
      urlFingerprint: fingerprint,
      urlHint: urlHint(new URL(url)),
      etag: null,
      lastModified: null,
      contentHash: null,
      lastError: null,
      consecutiveFailures: 0,
    } satisfies Partial<ChannelConnection>);
    return true;
  }

  private async assertUnique(
    current: ChannelConnectionRecord,
    fingerprint: string | undefined,
  ): Promise<void> {
    const duplicate = await this.connections.exists({
      organizationId: current.organizationId,
      propertyId: current.propertyId,
      urlFingerprint: fingerprint,
      _id: { $ne: current._id },
    });
    if (duplicate) throw AppException.conflict(DUPLICATE_MESSAGE);
  }

  private async insert(input: NewConnection): Promise<ChannelConnectionRecord> {
    const fingerprint = this.crypto.fingerprint(input.url);
    const filter = {
      organizationId: input.organizationId,
      propertyId: input.propertyId,
      urlFingerprint: fingerprint,
    };
    if (await this.connections.exists(filter)) throw AppException.conflict(DUPLICATE_MESSAGE);
    try {
      const created = await this.connections.create({
        ...filter,
        channel: input.channel,
        label: input.label,
        urlEncrypted: this.crypto.encrypt(input.url, input.organizationId.toHexString()),
        urlHint: input.urlHint,
        isDemo: input.isDemo,
        // The first sync is started explicitly; the scheduler only steps in if it never ran.
        nextSyncAt: new Date(this.clock.now().getTime() + SYNC_LEASE_MS),
      });
      return created.toObject<ChannelConnectionRecord>();
    } catch (error) {
      if (isDuplicateKeyError(error)) throw AppException.conflict(DUPLICATE_MESSAGE);
      throw error;
    }
  }

  private startInitialSync(connectionId: Types.ObjectId): void {
    const id = connectionId.toHexString();
    void this.sync.syncConnection(id, 'initial').catch((error: unknown) => {
      this.logger.error({ err: error, connectionId: id }, 'Initial calendar sync did not run');
    });
  }
}
