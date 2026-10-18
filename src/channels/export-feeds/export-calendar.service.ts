import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { todayIn } from '@stayledger/contracts';
import type { Model } from 'mongoose';
import { CryptoService } from '../../common/crypto/crypto.service.js';
import { AppException } from '../../common/http/app-exception.js';
import { Clock } from '../../common/time/clock.js';
import { ComplianceEnforcement } from '../../compliance/compliance-ports.js';
import { Property, type PropertyRecord } from '../../properties/property.schema.js';
import type { ExportedFeed } from '../../reservations/conflicts/conflict-detector.js';
import {
  EXPORTED_FEED_FIELDS,
  type ExportedFeedRecord,
  toExportedFeed,
} from '../../reservations/conflicts/echoes.js';
import { isImported } from '../../reservations/reservation-rules.js';
import { Reservation, type ReservationRecord } from '../../reservations/reservation.schema.js';
import { ChannelConnection } from '../schemas/connection.schema.js';
import {
  ACTIVE_FEED,
  echoingFeeds,
  ExportFeed,
  type ExportFeedRecord,
} from '../schemas/export-feed.schema.js';
import {
  buildExportCalendar,
  echoesOfOurFeeds,
  type ExportEntry,
  exportWindow,
  selectExportEntries,
} from './export-calendar.js';
import { etagFor } from './etag.js';

const FEED_FILE = /^([A-Za-z0-9_-]{20,128})\.ics$/;
/** Access statistics are written at most this often per feed. */
const ACCESS_RECORD_INTERVAL_MS = 60_000;

export interface RenderedCalendar {
  body: string;
  /** Strong validator: hash of the exact body. */
  etag: string;
}

type ExportEntryRecord = Pick<
  ReservationRecord,
  | '_id'
  | 'kind'
  | 'source'
  | 'channel'
  | 'connectionId'
  | 'checkIn'
  | 'checkOut'
  | 'limitEcho'
  | 'createdAt'
  | 'updatedAt'
>;

function toExportEntry(record: ExportEntryRecord): ExportEntry {
  return {
    id: record._id.toHexString(),
    kind: record.kind,
    channel: record.channel,
    connectionId: record.connectionId?.toHexString() ?? null,
    imported: isImported(record),
    limitEcho: record.limitEcho ?? false,
    checkIn: record.checkIn,
    checkOut: record.checkOut,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/** Renders export feeds for the platforms that poll them (public, token-authenticated). */
@Injectable()
export class ExportCalendarService {
  constructor(
    @InjectModel(ExportFeed.name) private readonly feeds: Model<ExportFeed>,
    @InjectModel(Property.name) private readonly properties: Model<Property>,
    @InjectModel(Reservation.name) private readonly reservations: Model<Reservation>,
    @InjectModel(ChannelConnection.name)
    private readonly connections: Model<ChannelConnection>,
    private readonly compliance: ComplianceEnforcement,
    private readonly crypto: CryptoService,
    private readonly clock: Clock,
  ) {}

  /**
   * Unknown, revoked or retired (deleted) feeds and archived properties all
   * answer 404, and so do demo feeds and demo properties: their hub links are
   * samples to look at, never calendars a platform can import (a demo
   * property must not work as an extra listing outside the plan).
   */
  async render(file: string): Promise<RenderedCalendar> {
    const token = FEED_FILE.exec(file)?.[1];
    const feed = token
      ? await this.feeds
          .findOne({ tokenHash: this.crypto.hashToken(token), ...ACTIVE_FEED })
          .lean<ExportFeedRecord>()
      : null;
    if (!feed || feed.isDemo) throw AppException.notFound('Calendar');
    const property = await this.properties
      .findOne({ _id: feed.propertyId, organizationId: feed.organizationId })
      .lean<PropertyRecord>();
    if (!property || property.status !== 'active' || property.isDemo) {
      throw AppException.notFound('Calendar');
    }

    const now = this.clock.now();
    const today = todayIn(property.timezone, now);
    const [entries, destinationConnectionIds, propertyFeeds, limit] = await Promise.all([
      this.entries(feed, today),
      this.destinationConnections(feed),
      this.propertyFeeds(feed, now),
      this.compliance.enforcementBlock(feed.organizationId, feed.propertyId, today),
    ]);
    const body = buildExportCalendar({
      propertyName: property.name,
      entries: selectExportEntries(entries, {
        destination: feed.destination,
        includeBlocks: feed.includeBlocks,
        destinationConnectionIds,
        echoIds: echoesOfOurFeeds(entries, propertyFeeds),
      }),
      limit: limit ? { propertyId: property._id.toHexString(), ...limit } : null,
    });
    await this.recordAccess(feed, now);
    return { body, etag: etagFor(body) };
  }

  private async entries(feed: ExportFeedRecord, today: string): Promise<ExportEntry[]> {
    const window = exportWindow(today);
    const records = await this.reservations
      .find(
        {
          organizationId: feed.organizationId,
          propertyId: feed.propertyId,
          status: { $ne: 'cancelled' },
          checkIn: { $lte: window.checkInTo },
          checkOut: { $gte: window.checkOutFrom },
        },
        {
          kind: 1,
          source: 1,
          channel: 1,
          connectionId: 1,
          checkIn: 1,
          checkOut: 1,
          limitEcho: 1,
          createdAt: 1,
          updatedAt: 1,
        },
      )
      .lean<ExportEntryRecord[]>();
    return records.map(toExportEntry);
  }

  /**
   * Every export feed of the property, including those retired within the
   * grace period: platforms importing one echo our events back.
   */
  private async propertyFeeds(feed: ExportFeedRecord, now: Date): Promise<ExportedFeed[]> {
    const feeds = await this.feeds
      .find(
        { organizationId: feed.organizationId, propertyId: feed.propertyId, ...echoingFeeds(now) },
        EXPORTED_FEED_FIELDS,
      )
      .lean<ExportedFeedRecord[]>();
    return feeds.map(toExportedFeed);
  }

  /** Connections importing from the destination: their entries must not echo back to it. */
  private async destinationConnections(feed: ExportFeedRecord): Promise<Set<string>> {
    if (feed.destination === 'any') return new Set();
    const connections = await this.connections
      .find(
        {
          organizationId: feed.organizationId,
          propertyId: feed.propertyId,
          channel: feed.destination,
        },
        { _id: 1 },
      )
      .lean<{ _id: ExportFeedRecord['_id'] }[]>();
    return new Set(connections.map((connection) => connection._id.toHexString()));
  }

  private async recordAccess(feed: ExportFeedRecord, now: Date): Promise<void> {
    await this.feeds.updateOne(
      {
        _id: feed._id,
        $or: [
          { lastAccessedAt: null },
          { lastAccessedAt: { $lte: new Date(now.getTime() - ACCESS_RECORD_INTERVAL_MS) } },
        ],
      },
      { $set: { lastAccessedAt: now }, $inc: { accessCount: 1 } },
    );
  }
}
