import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  SYNC_ERROR_HELP,
  type SyncRun as SyncRunDto,
  type SyncRunStats,
  type SyncTrigger,
  todayIn,
} from '@stayledger/contracts';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { Model } from 'mongoose';
import { CryptoService } from '../../common/crypto/crypto.service.js';
import { toObjectId } from '../../common/mongo/object-id.js';
import { Clock } from '../../common/time/clock.js';
import { AppConfig } from '../../config/app-config.js';
import { EntitlementsService } from '../../organizations/entitlements.service.js';
import { Property, type PropertyRecord } from '../../properties/property.schema.js';
import { type FeedFetchError, toSyncFailure } from '../fetching/feed-fetch-error.js';
import { FeedSources } from '../fetching/feed-sources.js';
import { countFutureEvents, interpretFeed } from '../ical/feed-interpreter.js';
import { ChannelConnection, type ChannelConnectionRecord } from '../schemas/connection.schema.js';
import { SyncRun, type SyncRunRecord } from '../schemas/sync-run.schema.js';
import { EntryImporter } from './entry-importer.js';
import { SyncLeases } from './sync-leases.js';
import { SyncReporter } from './sync-reporter.js';
import {
  healthAfterSync,
  isSuspiciousDrop,
  nextSyncAfterFailure,
  nextSyncAfterSuccess,
  syncIntervalMinutes,
} from './sync-policy.js';
import { toSyncRunDto } from './sync-run.presenter.js';

interface Validators {
  etag: string | null;
  lastModified: string | null;
}

type SyncOutcome =
  | { status: 'not_modified'; httpStatus: number | null; validators: Validators | null }
  | {
      status: 'success' | 'held_back';
      httpStatus: number | null;
      stats: SyncRunStats;
      futureEventCount: number;
      horizonEnd: string | null;
      contentHash: string;
      validators: Validators;
      /** Entries a further absence would cancel; the next fetch must re-read the body. */
      awaitingConfirmation: number;
    }
  | { status: 'failed'; httpStatus: number | null; error: FeedFetchError };

const EMPTY_STATS: SyncRunStats = {
  events: 0,
  added: 0,
  updated: 0,
  cancelled: 0,
  unchanged: 0,
  ignored: 0,
};

/**
 * The sync engine: fetches one connection's feed, imports it, and records the
 * outcome (connection state, sync run, alerts, activity, domain events).
 * Every sync holds the connection's lease (see {@link SyncLeases}).
 */
@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);

  constructor(
    @InjectModel(ChannelConnection.name)
    private readonly connections: Model<ChannelConnection>,
    @InjectModel(SyncRun.name) private readonly runs: Model<SyncRun>,
    @InjectModel(Property.name) private readonly properties: Model<Property>,
    private readonly sources: FeedSources,
    private readonly importer: EntryImporter,
    private readonly reporter: SyncReporter,
    private readonly leases: SyncLeases,
    private readonly entitlements: EntitlementsService,
    private readonly crypto: CryptoService,
    private readonly config: AppConfig,
    private readonly clock: Clock,
  ) {}

  /**
   * Syncs a connection now and returns the recorded run. Callers must have
   * checked that the connection belongs to their tenant. Throws 409 while
   * another sync holds the connection and, for `manual` syncs, 429 within
   * MANUAL_SYNC_COOLDOWN_SECONDS of the previous manual sync.
   */
  async syncConnection(connectionId: string, trigger: SyncTrigger): Promise<SyncRunDto> {
    const connection = await this.leases.claim(toObjectId(connectionId), {
      manual: trigger === 'manual',
    });
    return this.runAndRelease(connection, trigger);
  }

  /** Runs a sync on a connection this process has claimed, then releases the lease. */
  async runAndRelease(
    connection: ChannelConnectionRecord,
    trigger: SyncTrigger,
  ): Promise<SyncRunDto> {
    try {
      return await this.run(connection, trigger);
    } finally {
      await this.leases.release(connection._id);
    }
  }

  private async run(
    connection: ChannelConnectionRecord,
    trigger: SyncTrigger,
  ): Promise<SyncRunDto> {
    const property = await this.properties
      .findOne({ _id: connection.propertyId, organizationId: connection.organizationId })
      .lean<PropertyRecord>();
    if (!property) {
      // Properties are archived, never deleted; stop polling an orphan instead of retrying forever.
      await this.connections.updateOne(
        { _id: connection._id },
        { $set: { paused: true, health: 'paused' } },
      );
      throw new Error(`Property of connection ${connection._id.toHexString()} not found`);
    }

    const startedAt = this.clock.now();
    const started = performance.now();
    const outcome = await this.attempt(connection, property, startedAt);
    const finishedAt = this.clock.now();
    const durationMs = Math.round(performance.now() - started);

    const failed = outcome.status === 'failed';
    const consecutiveFailures = failed ? connection.consecutiveFailures + 1 : 0;
    const health = healthAfterSync(outcome.status, connection.paused);
    const error = failed
      ? {
          code: outcome.error.code,
          message: SYNC_ERROR_HELP[outcome.error.code],
          at: finishedAt,
          httpStatus: outcome.httpStatus,
        }
      : null;
    const nextSyncAt = await this.nextSyncAt(connection, finishedAt, consecutiveFailures);

    await this.connections.updateOne(
      { _id: connection._id },
      {
        $set: {
          health,
          lastSyncAt: finishedAt,
          nextSyncAt,
          consecutiveFailures,
          ...(error ? { lastError: error } : { lastError: null, lastSuccessAt: finishedAt }),
          ...this.feedState(outcome),
        },
      },
    );
    const stats = 'stats' in outcome ? outcome.stats : EMPTY_STATS;
    const run = await this.runs.create({
      organizationId: connection.organizationId,
      connectionId: connection._id,
      propertyId: connection.propertyId,
      channel: connection.channel,
      trigger,
      status: outcome.status,
      startedAt,
      finishedAt,
      durationMs,
      httpStatus: outcome.httpStatus,
      stats,
      error,
    });
    await this.reporter.report({
      connection,
      property,
      status: outcome.status,
      stats,
      errorCode: error?.code ?? null,
      health,
      consecutiveFailures,
      finishedAt,
    });
    return toSyncRunDto(run.toObject<SyncRunRecord>());
  }

  /** Fetches, parses and imports the feed. Fetch and feed errors become a failed outcome. */
  private async attempt(
    connection: ChannelConnectionRecord,
    property: PropertyRecord,
    now: Date,
  ): Promise<SyncOutcome> {
    try {
      const url = this.crypto.decrypt(
        connection.urlEncrypted,
        connection.organizationId.toHexString(),
      );
      const response = await this.sources.forConnection(connection, url).fetch({
        url,
        timezone: property.timezone,
        now,
        etag: connection.etag,
        lastModified: connection.lastModified,
      });
      if (response.notModified)
        return { status: 'not_modified', httpStatus: response.httpStatus, validators: null };

      const validators = { etag: response.etag, lastModified: response.lastModified };
      const contentHash = createHash('sha256').update(response.body).digest('hex');
      if (contentHash === connection.contentHash)
        return { status: 'not_modified', httpStatus: response.httpStatus, validators };

      const today = todayIn(property.timezone, now);
      const feed = interpretFeed(response.body, connection.channel, property.timezone);
      const futureEventCount = countFutureEvents(feed.events, today);
      const suspicious = isSuspiciousDrop(connection.futureEventCount, futureEventCount);
      const plan = await this.importer.apply(
        connection,
        feed.events,
        {
          today,
          previousHorizonEnd: connection.horizonEnd,
          applyRemovals: !suspicious && !feed.truncated,
        },
        now,
      );
      return {
        status: suspicious ? 'held_back' : 'success',
        httpStatus: response.httpStatus,
        stats: {
          events: feed.total,
          added: plan.stats.added,
          updated: plan.stats.updated,
          cancelled: plan.stats.cancelled,
          unchanged: plan.stats.unchanged,
          ignored: feed.ignored + plan.stats.ignored,
        },
        futureEventCount,
        horizonEnd: plan.horizonEnd,
        contentHash,
        validators,
        awaitingConfirmation: plan.awaitingConfirmation,
      };
    } catch (error) {
      const failure = toSyncFailure(error, this.logger, connection._id.toHexString());
      return { status: 'failed', httpStatus: failure.httpStatus, error: failure };
    }
  }

  /**
   * Feed bookkeeping after a fetch. A held-back fetch keeps the previous
   * baseline so the anomaly guard keeps comparing against the last good feed;
   * while removals await confirmation, validators and the content hash are
   * dropped so the next fetch re-reads the feed instead of short-cutting.
   */
  private feedState(outcome: SyncOutcome): Partial<ChannelConnection> {
    if (outcome.status === 'failed') return {};
    if (outcome.status === 'not_modified') return outcome.validators ?? {};
    if (outcome.status === 'held_back') return { eventCount: outcome.stats.events };
    const confirmNext = outcome.awaitingConfirmation > 0;
    return {
      eventCount: outcome.stats.events,
      futureEventCount: outcome.futureEventCount,
      horizonEnd: outcome.horizonEnd,
      etag: confirmNext ? null : outcome.validators.etag,
      lastModified: confirmNext ? null : outcome.validators.lastModified,
      contentHash: confirmNext ? null : outcome.contentHash,
    };
  }

  private async nextSyncAt(
    connection: ChannelConnectionRecord,
    now: Date,
    consecutiveFailures: number,
  ): Promise<Date> {
    const plan = await this.entitlements.entitlements(connection.organizationId);
    const interval = syncIntervalMinutes(
      this.config.get('SYNC_INTERVAL_MINUTES'),
      plan.minSyncIntervalMinutes,
    );
    return consecutiveFailures > 0
      ? nextSyncAfterFailure(now, interval, consecutiveFailures)
      : nextSyncAfterSuccess(now, interval);
  }
}
