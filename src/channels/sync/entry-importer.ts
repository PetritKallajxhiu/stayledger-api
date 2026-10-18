import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type IsoDate, nightsBetween } from '@stayledger/contracts';
import type { AnyBulkWriteOperation, Model } from 'mongoose';
import { toObjectId } from '../../common/mongo/object-id.js';
import { ComplianceEnforcement } from '../../compliance/compliance-ports.js';
import { Reservation, type ReservationRecord } from '../../reservations/reservation.schema.js';
import type { ClassifiedEvent } from '../ical/event-classifier.js';
import type { ChannelConnectionRecord } from '../schemas/connection.schema.js';
import { echoingFeeds, ExportFeed, type ExportFeedRecord } from '../schemas/export-feed.schema.js';
import {
  type EntryChange,
  type ImportContext,
  type ImportedEntry,
  type ImportPlan,
  planImport,
} from './import-plan.js';
import { isLimitEcho, type LimitRange, receivesOurFeeds } from './limit-echoes.js';

type ImportedRecord = Pick<
  ReservationRecord,
  | '_id'
  | 'externalUid'
  | 'kind'
  | 'status'
  | 'checkIn'
  | 'checkOut'
  | 'blockReason'
  | 'missingCount'
  | 'cancellationReason'
  | 'classifiedByMember'
>;

function toImportedEntry(record: ImportedRecord): ImportedEntry {
  return {
    id: record._id.toHexString(),
    externalUid: record.externalUid ?? '',
    kind: record.kind,
    status: record.status,
    checkIn: record.checkIn,
    checkOut: record.checkOut,
    blockReason: record.blockReason,
    missingCount: record.missingCount,
    cancellationReason: record.cancellationReason,
    classifiedByMember: record.classifiedByMember ?? false,
  };
}

/** Fields an imported entry takes from its feed event. */
function eventFields(event: ClassifiedEvent) {
  return {
    kind: event.kind,
    status: event.status,
    checkIn: event.checkIn,
    checkOut: event.checkOut,
    nights: nightsBetween(event.checkIn, event.checkOut),
    blockReason: event.blockReason,
    externalRef: event.externalRef,
    feedSummary: event.feedSummary,
  };
}

/**
 * Applies an import plan to the reservations collection. Every write is
 * idempotent (new entries are upserted on organizationId + connectionId +
 * externalUid), so a sync interrupted halfway is completed by the next one.
 * New entries that copy our night-cap limit block are flagged as such.
 */
@Injectable()
export class EntryImporter {
  constructor(
    @InjectModel(Reservation.name) private readonly reservations: Model<Reservation>,
    @InjectModel(ExportFeed.name) private readonly exportFeeds: Model<ExportFeed>,
    private readonly compliance: ComplianceEnforcement,
  ) {}

  async apply(
    connection: ChannelConnectionRecord,
    events: ClassifiedEvent[],
    context: ImportContext,
    now: Date,
  ): Promise<ImportPlan> {
    const existing = await this.reservations
      .find(
        {
          organizationId: connection.organizationId,
          connectionId: connection._id,
          externalUid: { $type: 'string' },
        },
        {
          externalUid: 1,
          kind: 1,
          status: 1,
          checkIn: 1,
          checkOut: 1,
          blockReason: 1,
          missingCount: 1,
          cancellationReason: 1,
          classifiedByMember: 1,
        },
      )
      .lean<ImportedRecord[]>();
    const plan = planImport(existing.map(toImportedEntry), events, context);
    const limit = plan.changes.some((change) => change.type === 'add')
      ? await this.limitInForce(connection, context.today, now)
      : null;
    const operations = plan.changes.map((change) => this.operation(connection, change, now, limit));
    if (operations.length) await this.reservations.bulkWrite(operations, { ordered: false });
    return plan;
  }

  /**
   * The night-cap limit block our feeds publish to this connection's platform
   * right now, or `null` when none of the property's feeds (including those
   * retired within their grace period) reaches the platform or enforcement is
   * not active. Read before the new entries are written, so they cannot
   * affect the count that decides it.
   */
  private async limitInForce(
    connection: ChannelConnectionRecord,
    today: IsoDate,
    now: Date,
  ): Promise<LimitRange | null> {
    const feeds = await this.exportFeeds
      .find(
        {
          organizationId: connection.organizationId,
          propertyId: connection.propertyId,
          ...echoingFeeds(now),
        },
        { destination: 1 },
      )
      .lean<Pick<ExportFeedRecord, 'destination'>[]>();
    const destinations = feeds.map((feed) => feed.destination);
    if (!receivesOurFeeds(connection.channel, destinations)) return null;
    return this.compliance.enforcementBlock(
      connection.organizationId,
      connection.propertyId,
      today,
    );
  }

  private operation(
    connection: ChannelConnectionRecord,
    change: EntryChange,
    now: Date,
    limit: LimitRange | null,
  ): AnyBulkWriteOperation<Reservation> {
    if (change.type === 'add') {
      return {
        updateOne: {
          filter: {
            organizationId: connection.organizationId,
            connectionId: connection._id,
            externalUid: change.event.uid,
          },
          update: {
            $setOnInsert: this.newEntry(
              connection,
              change.event,
              now,
              isLimitEcho(change.event, connection.channel, limit),
            ),
          },
          upsert: true,
        },
      };
    }
    const filter = { organizationId: connection.organizationId, _id: toObjectId(change.id) };
    switch (change.type) {
      case 'update':
        return {
          updateOne: {
            filter,
            update: {
              $set: {
                ...eventFields(change.event),
                lastSeenAt: now,
                missingCount: 0,
                ...(change.reactivated ? { cancelledAt: null, cancellationReason: null } : {}),
              },
            },
          },
        };
      case 'cancel':
        return {
          updateOne: {
            filter,
            update: {
              $set: {
                ...eventFields(change.event),
                cancelledAt: now,
                cancellationReason: 'cancelled_in_feed',
                lastSeenAt: now,
                missingCount: 0,
              },
            },
          },
        };
      // Bookkeeping only: updatedAt is left alone, so export feeds (whose
      // DTSTAMP and ETag derive from it) only change when availability does.
      case 'seen':
        return {
          updateOne: {
            filter,
            update: {
              $set: {
                lastSeenAt: now,
                missingCount: 0,
                externalRef: change.event.externalRef,
                feedSummary: change.event.feedSummary,
              },
            },
            timestamps: false,
          },
        };
      case 'missing':
        return {
          updateOne: { filter, update: { $inc: { missingCount: 1 } }, timestamps: false },
        };
      case 'remove':
        return {
          updateOne: {
            filter,
            update: {
              $set: {
                status: 'cancelled',
                cancelledAt: now,
                cancellationReason: 'removed_from_feed',
              },
              $inc: { missingCount: 1 },
            },
          },
        };
    }
  }

  private newEntry(
    connection: ChannelConnectionRecord,
    event: ClassifiedEvent,
    now: Date,
    limitEcho: boolean,
  ): Omit<Reservation, 'createdAt' | 'updatedAt'> {
    return {
      organizationId: connection.organizationId,
      propertyId: connection.propertyId,
      source: connection.isDemo ? 'demo' : 'ical',
      channel: connection.channel,
      ...eventFields(event),
      guestName: null,
      guestCount: null,
      notes: null,
      connectionId: connection._id,
      externalUid: event.uid,
      cancelledAt: null,
      cancellationReason: null,
      firstSeenAt: now,
      lastSeenAt: now,
      missingCount: 0,
      classifiedByMember: false,
      limitEcho,
      isDemo: connection.isDemo,
      createdBy: null,
    };
  }
}
