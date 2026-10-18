import { Injectable, type OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { todayIn } from '@stayledger/contracts';
import type { Model, Types } from 'mongoose';
import { ActivityService } from '../../activity/activity.service.js';
import { AlertsService, type OpenAlert } from '../../alerts/alerts.service.js';
import { echoingFeeds, ExportFeed } from '../../channels/schemas/export-feed.schema.js';
import { EventBus } from '../../common/events/event-bus.js';
import { toObjectId } from '../../common/mongo/object-id.js';
import { Clock } from '../../common/time/clock.js';
import { PropertiesService } from '../../properties/properties.service.js';
import { Conflict, type ConflictRecord } from '../conflict.schema.js';
import { Reservation } from '../reservation.schema.js';
import {
  type DetectedConflict,
  type DetectionEntry,
  detectConflicts,
  type ExportedFeed,
} from './conflict-detector.js';
import {
  conflictActivitySummary,
  conflictAlertKey,
  conflictMessage,
  conflictTitle,
  type ConflictParty,
} from './conflict-messages.js';
import {
  reconcileConflicts,
  type RefreshedConflict,
  type ReopenedConflict,
  type StoredConflict,
} from './conflict-reconciliation.js';
import {
  DETECTION_FIELDS,
  type DetectionRecord,
  EXPORTED_FEED_FIELDS,
  type ExportedFeedRecord,
  toDetectionEntry,
  toExportedFeed,
} from './echoes.js';

/** One recompute run for one property. */
interface Run {
  organizationId: Types.ObjectId;
  propertyId: Types.ObjectId;
  propertyName: string;
  entries: Map<string, DetectionEntry>;
  now: Date;
}

function toStoredConflict(conflict: ConflictRecord): StoredConflict {
  return {
    id: conflict._id.toHexString(),
    key: conflict.key,
    status: conflict.status,
    type: conflict.type,
    channels: [conflict.channels[0] ?? null, conflict.channels[1] ?? null],
    overlapStart: conflict.overlapStart,
    overlapEnd: conflict.overlapEnd,
    nights: conflict.nights,
  };
}

function storedFields(conflict: DetectedConflict) {
  return {
    type: conflict.type,
    severity: conflict.severity,
    reservationIds: conflict.reservationIds.map(toObjectId),
    channels: conflict.channels,
    overlapStart: conflict.overlapStart,
    overlapEnd: conflict.overlapEnd,
    nights: conflict.nights,
  };
}

/**
 * Keeps stored conflicts, their alerts and the activity trail in line with the
 * entries of a property. Runs after every reservation change (manual edits,
 * syncs, demo data) through the `reservations.changed` event, and for
 * conflicts whose overlap has just ended (see `ConflictSweeper`).
 *
 * Every state change is a conditional update on the previous state, so
 * concurrent recomputes of one property never alert twice, and a repeated
 * recompute is a no-op.
 */
@Injectable()
export class ConflictDetectionService implements OnModuleInit {
  constructor(
    @InjectModel(Conflict.name) private readonly conflicts: Model<Conflict>,
    @InjectModel(Reservation.name) private readonly reservations: Model<Reservation>,
    @InjectModel(ExportFeed.name) private readonly exportFeeds: Model<ExportFeed>,
    private readonly properties: PropertiesService,
    private readonly alerts: AlertsService,
    private readonly activity: ActivityService,
    private readonly events: EventBus,
    private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(
      'reservations.changed',
      'conflicts.recompute',
      async ({ organizationId, propertyIds }) => {
        for (const propertyId of new Set(propertyIds)) {
          await this.recompute(toObjectId(organizationId), toObjectId(propertyId));
        }
      },
    );
    // An archived property has no live conflicts: recomputing resolves them.
    this.events.subscribe(
      'property.archived',
      'conflicts.recompute',
      ({ organizationId, propertyId }) =>
        this.recompute(toObjectId(organizationId), toObjectId(propertyId)),
    );
  }

  /** Detects the property's conflicts and applies the differences to what is stored. */
  async recompute(organizationId: Types.ObjectId, propertyId: Types.ObjectId): Promise<void> {
    const property = await this.properties.findRecord(organizationId, propertyId);
    const active = property?.status === 'active';
    const now = this.clock.now();
    const today = todayIn(property?.timezone ?? 'UTC', now);
    const [entries, exportFeeds] = active
      ? await Promise.all([
          this.loadEntries(organizationId, propertyId),
          this.loadExportFeeds(organizationId, propertyId, now),
        ])
      : [[], []];
    const detected = detectConflicts(entries, exportFeeds, today);
    const stored = await this.conflicts
      .find({
        organizationId,
        propertyId,
        $or: [
          { status: { $in: ['open', 'dismissed'] } },
          { key: { $in: detected.map((conflict) => conflict.key) } },
        ],
      })
      .lean<ConflictRecord[]>();

    const changes = reconcileConflicts(stored.map(toStoredConflict), detected, today);
    const run: Run = {
      organizationId,
      propertyId,
      propertyName: property?.name ?? 'a removed property',
      entries: new Map(entries.map((entry) => [entry.id, entry])),
      now,
    };
    for (const conflict of changes.opened) await this.open(run, conflict);
    for (const change of changes.reopened) await this.reopen(run, change);
    for (const change of changes.refreshed) await this.refresh(run, change);
    for (const conflict of changes.resolved) await this.resolve(run, conflict);
    for (const conflict of changes.lapsed) await this.lapse(run, conflict);
    for (const conflict of changes.expired) await this.expire(run, conflict);
  }

  private async loadEntries(
    organizationId: Types.ObjectId,
    propertyId: Types.ObjectId,
  ): Promise<DetectionEntry[]> {
    const entries = await this.reservations
      .find({ organizationId, propertyId, status: { $in: ['confirmed', 'tentative'] } })
      .select(DETECTION_FIELDS)
      .lean<DetectionRecord[]>();
    return entries.map(toDetectionEntry);
  }

  /** Feeds platforms may still echo, including those retired within their grace period. */
  private async loadExportFeeds(
    organizationId: Types.ObjectId,
    propertyId: Types.ObjectId,
    now: Date,
  ): Promise<ExportedFeed[]> {
    const feeds = await this.exportFeeds
      .find({ organizationId, propertyId, ...echoingFeeds(now) })
      .select(EXPORTED_FEED_FIELDS)
      .lean<ExportedFeedRecord[]>();
    return feeds.map(toExportedFeed);
  }

  private async open(run: Run, conflict: DetectedConflict): Promise<void> {
    const result = await this.conflicts.updateOne(
      { organizationId: run.organizationId, key: conflict.key },
      {
        $setOnInsert: {
          propertyId: run.propertyId,
          ...storedFields(conflict),
          status: 'open',
          detectedAt: run.now,
          resolvedAt: null,
        },
      },
      { upsert: true },
    );
    // Not inserted: a concurrent recompute opened it and raised the alert.
    if (result.upsertedId) await this.announce(run, result.upsertedId.toString(), conflict);
  }

  private async reopen(run: Run, change: ReopenedConflict): Promise<void> {
    const { id, status, detected: conflict } = change;
    const result = await this.conflicts.updateOne(
      { organizationId: run.organizationId, _id: toObjectId(id), status },
      {
        $set: {
          ...storedFields(conflict),
          status: 'open',
          detectedAt: run.now,
          resolvedAt: null,
        },
      },
    );
    if (result.modifiedCount) await this.announce(run, id, conflict);
  }

  private async refresh(run: Run, change: RefreshedConflict): Promise<void> {
    const result = await this.conflicts.updateOne(
      { organizationId: run.organizationId, _id: toObjectId(change.id), status: change.status },
      { $set: storedFields(change.detected) },
    );
    if (!result.modifiedCount || change.status !== 'open') return;
    const alert = this.alertFor(run, change.id, change.detected);
    // A block that became a booking is a new, more severe condition: replace the
    // alert so the team is notified, instead of quietly rewording the old one.
    if (change.previousType !== change.detected.type) {
      await this.alerts.resolve(run.organizationId, alert.key);
    }
    await this.alerts.open(alert);
  }

  private async resolve(run: Run, conflict: StoredConflict): Promise<void> {
    const result = await this.conflicts.updateOne(
      { organizationId: run.organizationId, _id: toObjectId(conflict.id), status: 'open' },
      { $set: { status: 'resolved', resolvedAt: run.now } },
    );
    if (!result.modifiedCount) return;
    await this.alerts.resolve(run.organizationId, conflictAlertKey(conflict.id));
    await this.activity.record({
      organizationId: run.organizationId,
      type: 'conflict.resolved',
      summary: conflictActivitySummary('resolved', conflict, run.propertyName),
      propertyId: run.propertyId,
      entity: { type: 'conflict', id: conflict.id },
    });
  }

  /**
   * An open conflict whose overlap is over: resolved with its alert, without
   * an activity entry, since nothing about the stays changed.
   */
  private async lapse(run: Run, conflict: StoredConflict): Promise<void> {
    const result = await this.conflicts.updateOne(
      { organizationId: run.organizationId, _id: toObjectId(conflict.id), status: 'open' },
      { $set: { status: 'resolved', resolvedAt: run.now } },
    );
    if (result.modifiedCount) {
      await this.alerts.resolve(run.organizationId, conflictAlertKey(conflict.id));
    }
  }

  /** A dismissed conflict whose overlap is gone; its alert was resolved on dismissal. */
  private async expire(run: Run, conflict: StoredConflict): Promise<void> {
    await this.conflicts.updateOne(
      { organizationId: run.organizationId, _id: toObjectId(conflict.id), status: 'dismissed' },
      { $set: { status: 'resolved' } },
    );
  }

  private async announce(run: Run, id: string, conflict: DetectedConflict): Promise<void> {
    await this.alerts.open(this.alertFor(run, id, conflict));
    await this.activity.record({
      organizationId: run.organizationId,
      type: 'conflict.detected',
      summary: conflictActivitySummary('detected', conflict, run.propertyName),
      propertyId: run.propertyId,
      entity: { type: 'conflict', id },
    });
  }

  private alertFor(run: Run, id: string, conflict: DetectedConflict): OpenAlert {
    const party = (index: 0 | 1): ConflictParty => ({
      kind: run.entries.get(conflict.reservationIds[index])?.kind ?? 'reservation',
      channel: conflict.channels[index],
    });
    return {
      organizationId: run.organizationId,
      key: conflictAlertKey(id),
      type: conflict.type,
      severity: conflict.severity,
      title: conflictTitle(conflict.type, run.propertyName),
      message: conflictMessage(conflict, [party(0), party(1)]),
      propertyId: run.propertyId,
      conflictId: toObjectId(id),
    };
  }
}
