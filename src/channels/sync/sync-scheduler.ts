import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { AppConfig } from '../../config/app-config.js';
import { SyncLeases } from './sync-leases.js';
import { CRASH_RETRY_MS } from './sync-policy.js';
import { SyncService } from './sync.service.js';

const INTERVAL_NAME = 'channels.sync-due-connections';
const TICK_MS = 30_000;

/**
 * Polls calendar feeds. Every 30 seconds it claims due connections one by one
 * (atomic lease, so several API instances can run it) and syncs up to
 * SYNC_CONCURRENCY of them at a time. Registered programmatically so
 * SYNC_SCHEDULER_ENABLED=false (tests, one-off workers) turns it off.
 */
@Injectable()
export class SyncScheduler implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(SyncScheduler.name);
  private running: Promise<void> | null = null;
  private stopping = false;

  constructor(
    private readonly sync: SyncService,
    private readonly leases: SyncLeases,
    private readonly registry: SchedulerRegistry,
    private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    if (!this.config.get('SYNC_SCHEDULER_ENABLED')) return;
    this.registry.addInterval(
      INTERVAL_NAME,
      setInterval(() => this.tick(), TICK_MS),
    );
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopping = true;
    if (this.registry.doesExist('interval', INTERVAL_NAME))
      this.registry.deleteInterval(INTERVAL_NAME);
    await this.running;
  }

  /** Starts a drain unless the previous one is still busy. */
  tick(): void {
    if (this.running || this.stopping) return;
    this.running = this.drain()
      .catch((error: unknown) => this.logger.error({ err: error }, 'Calendar sync round failed'))
      .finally(() => {
        this.running = null;
      });
  }

  /** Syncs due connections with bounded concurrency until none are due. */
  async drain(): Promise<void> {
    const workers = Array.from({ length: this.config.get('SYNC_CONCURRENCY') }, () => this.work());
    await Promise.all(workers);
  }

  private async work(): Promise<void> {
    while (!this.stopping) {
      const connection = await this.leases.claimDue();
      if (!connection) return;
      try {
        await this.sync.runAndRelease(connection, 'schedule');
      } catch (error) {
        this.logger.error(
          { err: error, connectionId: connection._id.toHexString() },
          'Scheduled calendar sync failed',
        );
        await this.leases.postpone(connection._id, CRASH_RETRY_MS);
      }
    }
  }
}
