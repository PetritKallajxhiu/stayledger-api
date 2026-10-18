import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { echoingFeeds, ExportFeed } from '../../channels/schemas/export-feed.schema.js';
import { Clock } from '../../common/time/clock.js';
import { Reservation, type ReservationRecord } from '../reservation.schema.js';
import {
  DETECTION_FIELDS,
  type DetectionRecord,
  EXPORTED_FEED_FIELDS,
  type ExportedFeedRecord,
  findEchoes,
} from './echoes.js';

const LIVE = ['confirmed', 'tentative'] as const;

/**
 * Tells which entries of a page are a platform's copy of dates we published,
 * so lists and the calendar can show them as such instead of as a second
 * guest. Uses exactly the rule conflict detection and night counts use.
 */
@Injectable()
export class EchoLookupService {
  constructor(
    @InjectModel(Reservation.name) private readonly reservations: Model<Reservation>,
    @InjectModel(ExportFeed.name) private readonly exportFeeds: Model<ExportFeed>,
    private readonly clock: Clock,
  ) {}

  /** Ids (hex) of the given entries that are echoes. Two queries per call, whatever the page size. */
  async echoIds(
    organizationId: Types.ObjectId,
    records: readonly Pick<ReservationRecord, 'propertyId' | 'checkIn' | 'checkOut' | 'source'>[],
  ): Promise<Set<string>> {
    // Only imported entries can be echoes; skip the queries for manual-only pages.
    const candidates = records.filter((record) => record.source !== 'manual');
    if (!candidates.length) return new Set();
    const propertyIds = uniqueIds(candidates.map((record) => record.propertyId));
    const from = candidates.reduce(
      (min, r) => (r.checkIn < min ? r.checkIn : min),
      candidates[0]!.checkIn,
    );
    const to = candidates.reduce(
      (max, r) => (r.checkOut > max ? r.checkOut : max),
      candidates[0]!.checkOut,
    );

    // Coverage only matters inside each candidate's own nights, so entries
    // overlapping the page's overall range are all the rule needs.
    const [entries, feeds] = await Promise.all([
      this.reservations
        .find(
          {
            organizationId,
            propertyId: { $in: propertyIds },
            status: { $in: [...LIVE] },
            checkIn: { $lt: to },
            checkOut: { $gt: from },
          },
          DETECTION_FIELDS,
        )
        .lean<DetectionRecord[]>(),
      this.exportFeeds
        .find(
          { organizationId, propertyId: { $in: propertyIds }, ...echoingFeeds(this.clock.now()) },
          EXPORTED_FEED_FIELDS,
        )
        .lean<ExportedFeedRecord[]>(),
    ]);
    return findEchoes(entries, feeds);
  }
}

function uniqueIds(ids: readonly Types.ObjectId[]): Types.ObjectId[] {
  const seen = new Map(ids.map((id) => [id.toHexString(), id]));
  return [...seen.values()];
}
