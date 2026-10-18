import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type ComplianceStatus, type IsoDate, startOfYear, todayIn } from '@stayledger/contracts';
import type { Model, Types } from 'mongoose';
import { echoingFeeds, ExportFeed } from '../channels/schemas/export-feed.schema.js';
import { Clock } from '../common/time/clock.js';
import {
  DETECTION_FIELDS,
  type DetectionRecord,
  EXPORTED_FEED_FIELDS,
  type ExportedFeedRecord,
  findEchoes,
} from '../reservations/conflicts/echoes.js';
import { Reservation } from '../reservations/reservation.schema.js';
import { computeComplianceStatus, type CountedStay, yearOf } from './compliance-calculator.js';
import { toComplianceSettingsDto } from './presenters.js';
import { PropertyCompliance, type PropertyComplianceRecord } from './property-compliance.schema.js';

/** What the evaluator needs to know about a property. */
export interface EvaluatedProperty {
  _id: Types.ObjectId;
  name: string;
  timezone: string;
}

export interface EvaluateOptions {
  /** Calendar year to count; defaults to the current year in each property's time zone. */
  year?: number;
  /** Property-local "today" when the caller already knows it; otherwise derived from the clock. */
  today?: IsoDate;
  /** Whether the organization's plan includes limit enforcement in export feeds. */
  limitEnforcement: boolean;
  /** Skip reading entries of untracked properties when only levels and alerts matter. */
  trackedOnly?: boolean;
}

/**
 * Loads what the calculator needs for many properties at once: one query each
 * for settings, calendar entries and export feeds, whatever the number of
 * properties.
 */
@Injectable()
export class ComplianceEvaluator {
  constructor(
    @InjectModel(PropertyCompliance.name) private readonly settings: Model<PropertyCompliance>,
    @InjectModel(Reservation.name) private readonly reservations: Model<Reservation>,
    @InjectModel(ExportFeed.name) private readonly exportFeeds: Model<ExportFeed>,
    private readonly clock: Clock,
  ) {}

  async loadSettings(
    organizationId: Types.ObjectId,
    propertyIds: Types.ObjectId[],
    options: { trackedOnly?: boolean } = {},
  ): Promise<Map<string, PropertyComplianceRecord>> {
    if (!propertyIds.length) return new Map();
    const records = await this.settings
      .find({
        organizationId,
        propertyId: { $in: propertyIds },
        ...(options.trackedOnly ? { jurisdiction: { $ne: null } } : {}),
      })
      .lean<PropertyComplianceRecord[]>();
    return new Map(records.map((record) => [record.propertyId.toHexString(), record]));
  }

  async statuses(
    organizationId: Types.ObjectId,
    properties: readonly EvaluatedProperty[],
    options: EvaluateOptions,
  ): Promise<ComplianceStatus[]> {
    const settings = await this.loadSettings(
      organizationId,
      properties.map((property) => property._id),
    );
    return this.evaluate(organizationId, properties, settings, options);
  }

  /** Like {@link statuses}, with settings the caller has already loaded. */
  async evaluate(
    organizationId: Types.ObjectId,
    properties: readonly EvaluatedProperty[],
    settings: ReadonlyMap<string, PropertyComplianceRecord>,
    options: EvaluateOptions,
  ): Promise<ComplianceStatus[]> {
    if (!properties.length) return [];
    const now = this.clock.now();
    const contexts = properties.map((property) => {
      const id = property._id.toHexString();
      const today = options.today ?? todayIn(property.timezone, now);
      return {
        property,
        id,
        today,
        year: options.year ?? yearOf(today),
        record: settings.get(id) ?? null,
      };
    });
    const counted = contexts.filter((c) => !options.trackedOnly || c.record?.jurisdiction);
    const years = contexts.map((c) => c.year);
    const stays = await this.loadStays(
      organizationId,
      counted.map((c) => c.property._id),
      Math.min(...years),
      Math.max(...years),
      now,
    );
    return contexts.map((c) =>
      computeComplianceStatus({
        propertyId: c.id,
        propertyName: c.property.name,
        settings: c.record ? toComplianceSettingsDto(c.record) : null,
        stays: stays.get(c.id) ?? [],
        year: c.year,
        today: c.today,
        limitEnforcementEntitled: options.limitEnforcement,
      }),
    );
  }

  /**
   * Countable entries overlapping the years, grouped by property id. Every
   * live entry is read, not only confirmed reservations, because echoes of
   * our export feeds are recognised by the entries they mirror; the echoes
   * themselves are left out, so mirrored nights are not counted twice, and
   * copies of our limit block are never counted at all.
   */
  private async loadStays(
    organizationId: Types.ObjectId,
    propertyIds: Types.ObjectId[],
    fromYear: number,
    toYear: number,
    now: Date,
  ): Promise<Map<string, CountedStay[]>> {
    const grouped = new Map<string, CountedStay[]>();
    if (!propertyIds.length) return grouped;
    const [entries, feeds] = await Promise.all([
      this.reservations
        .find(
          {
            organizationId,
            propertyId: { $in: propertyIds },
            status: { $in: ['confirmed', 'tentative'] },
            checkIn: { $lt: startOfYear(toYear + 1) },
            checkOut: { $gt: startOfYear(fromYear) },
          },
          DETECTION_FIELDS,
        )
        .lean<DetectionRecord[]>(),
      this.exportFeeds
        .find(
          { organizationId, propertyId: { $in: propertyIds }, ...echoingFeeds(now) },
          EXPORTED_FEED_FIELDS,
        )
        .lean<ExportedFeedRecord[]>(),
    ]);
    const echoes = findEchoes(entries, feeds);
    for (const entry of entries) {
      if (echoes.has(entry._id.toHexString())) continue;
      const id = entry.propertyId.toHexString();
      grouped.set(id, [
        ...(grouped.get(id) ?? []),
        {
          kind: entry.kind,
          status: entry.status,
          channel: entry.channel,
          checkIn: entry.checkIn,
          checkOut: entry.checkOut,
        },
      ]);
    }
    return grouped;
  }
}
