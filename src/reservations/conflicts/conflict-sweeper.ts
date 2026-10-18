import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { SchedulerRegistry } from '@nestjs/schedule';
import { addDays, todayIn } from '@stayledger/contracts';
import type { Model, Types } from 'mongoose';
import { Clock } from '../../common/time/clock.js';
import { AppConfig } from '../../config/app-config.js';
import {
  ExportFeed,
  RETIRED_FEED_GRACE_SECONDS,
} from '../../channels/schemas/export-feed.schema.js';
import { Conflict } from '../conflict.schema.js';
import { ConflictDetectionService } from './conflict-detection.service.js';

const INTERVAL_NAME = 'conflicts.sweep-ended';
const SWEEP_MS = 60 * 60_000;

interface PropertyKey {
  _id: { organizationId: Types.ObjectId; propertyId: Types.ObjectId };
}

/**
 * Some conflict results change with time alone, with nothing in the calendar
 * changing: a conflict ends when its last overlapping night is over, and a
 * retired export feed stops vouching for echoes when its grace period ends.
 * Every hour the affected properties are recomputed, which resolves ended
 * conflicts and their alerts quietly and reveals overlaps that are no longer
 * echoes (see `ConflictDetectionService`). Recomputing is idempotent,
 * so every API instance can sweep. SYNC_SCHEDULER_ENABLED=false turns it off,
 * like calendar polling.
 */
@Injectable()
export class ConflictSweeper implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(ConflictSweeper.name);
  private running: Promise<unknown> | null = null;

  constructor(
    @InjectModel(Conflict.name) private readonly conflicts: Model<Conflict>,
    @InjectModel(ExportFeed.name) private readonly exportFeeds: Model<ExportFeed>,
    private readonly detection: ConflictDetectionService,
    private readonly registry: SchedulerRegistry,
    private readonly config: AppConfig,
    private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    if (!this.config.get('SYNC_SCHEDULER_ENABLED')) return;
    this.registry.addInterval(
      INTERVAL_NAME,
      setInterval(() => this.tick(), SWEEP_MS),
    );
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.registry.doesExist('interval', INTERVAL_NAME))
      this.registry.deleteInterval(INTERVAL_NAME);
    await this.running;
  }

  private tick(): void {
    if (this.running) return;
    this.running = this.sweep()
      .catch((error: unknown) => this.logger.error({ err: error }, 'Conflict sweep failed'))
      .finally(() => {
        this.running = null;
      });
  }

  /**
   * Recomputes every property where time alone may have changed the result;
   * returns how many:
   * - an open conflict that may be over;
   * - an export feed retired longer ago than the echo grace period, whose
   *   platform copies no longer count as echoes (retired documents are kept a
   *   day beyond the grace period for exactly this).
   */
  async sweep(): Promise<number> {
    const now = this.clock.now();
    // No time zone is more than a day ahead of UTC; detection applies each property's own date.
    const latestToday = addDays(todayIn('UTC', now), 1);
    const graceEnded = new Date(now.getTime() - RETIRED_FEED_GRACE_SECONDS * 1000);
    const group = {
      $group: { _id: { organizationId: '$organizationId', propertyId: '$propertyId' } },
    };
    const [ending, retired] = await Promise.all([
      this.conflicts.aggregate<PropertyKey>([
        { $match: { status: 'open', overlapEnd: { $lte: latestToday } } },
        group,
      ]),
      this.exportFeeds.aggregate<PropertyKey>([
        { $match: { retiredAt: { $lte: graceEnded } } },
        group,
      ]),
    ]);
    const unique = new Map(
      [...ending, ...retired].map(({ _id }) => [
        `${_id.organizationId.toHexString()}:${_id.propertyId.toHexString()}`,
        _id,
      ]),
    );
    for (const key of unique.values()) {
      await this.detection.recompute(key.organizationId, key.propertyId);
    }
    return unique.size;
  }
}
