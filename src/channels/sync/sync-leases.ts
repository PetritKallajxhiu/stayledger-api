import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { MANUAL_SYNC_COOLDOWN_SECONDS } from '@stayledger/contracts';
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import type { Model, QueryFilter, Types } from 'mongoose';
import { AppException } from '../../common/http/app-exception.js';
import { Clock } from '../../common/time/clock.js';
import { ChannelConnection, type ChannelConnectionRecord } from '../schemas/connection.schema.js';
import { SYNC_LEASE_MS } from './sync-policy.js';

function leaseAvailable(now: Date): QueryFilter<ChannelConnection> {
  return { $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }] };
}

/**
 * Connection leases. Whoever syncs or deletes a connection holds its lease
 * first, so the scheduler (on any number of API instances), manual syncs and
 * deletions never work on the same connection at once. Leases expire on their
 * own if a process dies mid-sync.
 */
@Injectable()
export class SyncLeases {
  /** Lease owner identity of this process. */
  readonly owner = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;

  constructor(
    @InjectModel(ChannelConnection.name)
    private readonly connections: Model<ChannelConnection>,
    private readonly clock: Clock,
  ) {}

  /**
   * Claims one connection. Throws 404 when it does not exist, 409 while
   * another worker holds it and, with `manual`, 429 within
   * MANUAL_SYNC_COOLDOWN_SECONDS of the previous manual sync.
   */
  async claim(id: Types.ObjectId, options: { manual: boolean }): Promise<ChannelConnectionRecord> {
    const now = this.clock.now();
    const cooldownStart = new Date(now.getTime() - MANUAL_SYNC_COOLDOWN_SECONDS * 1000);
    const cooldownElapsed: QueryFilter<ChannelConnection> = {
      $or: [{ lastManualSyncAt: null }, { lastManualSyncAt: { $lte: cooldownStart } }],
    };
    const claimed = await this.connections
      .findOneAndUpdate(
        { _id: id, $and: [leaseAvailable(now), ...(options.manual ? [cooldownElapsed] : [])] },
        {
          $set: {
            ...this.lease(now),
            ...(options.manual ? { lastManualSyncAt: now } : {}),
          },
        },
        { returnDocument: 'after' },
      )
      .lean<ChannelConnectionRecord>();
    if (claimed) return claimed;

    const current = await this.connections.findById(id).lean<ChannelConnectionRecord>();
    if (!current) throw AppException.notFound('Calendar connection');
    if (options.manual && current.lastManualSyncAt && current.lastManualSyncAt > cooldownStart) {
      const seconds = Math.ceil(
        (current.lastManualSyncAt.getTime() - cooldownStart.getTime()) / 1000,
      );
      throw new AppException(
        HttpStatus.TOO_MANY_REQUESTS,
        'rate_limited',
        `This calendar was synced moments ago. Try again in ${seconds} seconds.`,
      );
    }
    throw AppException.conflict('This calendar is syncing right now. Try again in a moment.');
  }

  /** Atomically claims the most overdue unpaused connection, or `null` when none is due. */
  claimDue(): Promise<ChannelConnectionRecord | null> {
    const now = this.clock.now();
    return this.connections
      .findOneAndUpdate(
        { paused: false, nextSyncAt: { $lte: now }, ...leaseAvailable(now) },
        { $set: this.lease(now) },
        { sort: { nextSyncAt: 1 }, returnDocument: 'after' },
      )
      .lean<ChannelConnectionRecord>();
  }

  async release(id: Types.ObjectId): Promise<void> {
    await this.connections.updateOne(
      { _id: id, leaseOwner: this.owner },
      { $set: { leaseUntil: null, leaseOwner: null } },
    );
  }

  /** Moves a connection's next sync, e.g. after a sync crashed before recording one. */
  async postpone(id: Types.ObjectId, delayMs: number): Promise<void> {
    await this.connections.updateOne(
      { _id: id },
      { $set: { nextSyncAt: new Date(this.clock.now().getTime() + delayMs) } },
    );
  }

  private lease(now: Date): { leaseUntil: Date; leaseOwner: string } {
    return { leaseUntil: new Date(now.getTime() + SYNC_LEASE_MS), leaseOwner: this.owner };
  }
}
