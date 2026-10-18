import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { CHANNEL_KEYS, type ExportDestination } from '@stayledger/contracts';
import { Schema as MongooseSchema, type Types } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';
import { schemaOptions } from '../../database/schema-options.js';

/**
 * How long a deleted (retired) feed still counts as a destination of our
 * events. Platforms keep the copies of our events they imported until their
 * next refresh of the feed (Airbnb: about every 3 hours; some only daily), and
 * those copies must stay recognised as echoes rather than double bookings.
 * Retired documents are removed by a TTL index after {@link RETIRED_FEED_RETENTION_SECONDS}.
 */
export const RETIRED_FEED_GRACE_SECONDS = 48 * 60 * 60;

/**
 * How long a retired feed document is kept: a day beyond the grace period, so
 * the hourly conflict sweep can still find properties whose grace has just
 * ended and recompute them (their platform copies stop being echoes then).
 */
export const RETIRED_FEED_RETENTION_SECONDS = RETIRED_FEED_GRACE_SECONDS + 24 * 60 * 60;

/**
 * Feeds members manage and platforms can fetch: not retired. Equality with
 * `null` also matches the absent field, which is how active feeds are stored.
 */
export const ACTIVE_FEED = { retiredAt: null } as const;

/**
 * Feeds whose destination may still hold copies of our events, for echo
 * detection: active ones and those retired within the grace period. Correct
 * whether or not the TTL monitor has removed expired documents yet.
 */
export function echoingFeeds(now: Date) {
  const graceStart = new Date(now.getTime() - RETIRED_FEED_GRACE_SECONDS * 1000);
  return { retiredAt: { $not: { $lte: graceStart } } };
}

/**
 * A calendar we publish for one platform to import. The URL token is a bearer
 * secret: looked up by its SHA-256 hash, stored encrypted only so members can
 * copy the URL again, and revocable by regenerating.
 *
 * Deleting a feed retires it (`retiredAt`): it disappears from the API and its
 * URL stops working at once, but echo detection keeps counting it as a
 * destination for {@link RETIRED_FEED_GRACE_SECONDS}.
 */
@Schema(schemaOptions(COLLECTIONS.exportFeeds))
export class ExportFeed {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  organizationId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  propertyId!: Types.ObjectId;

  @Prop({ type: String, enum: [...CHANNEL_KEYS, 'any'], required: true })
  destination!: ExportDestination;

  @Prop({ default: true })
  includeBlocks!: boolean;

  @Prop({ required: true })
  tokenHash!: string;

  @Prop({ required: true })
  tokenEncrypted!: string;

  @Prop({ type: Date, default: null })
  lastAccessedAt!: Date | null;

  @Prop({ default: 0 })
  accessCount!: number;

  @Prop({ default: false })
  isDemo!: boolean;

  /** When a member deleted the feed. Absent (never `null`) while the feed is active. */
  @Prop({ type: Date })
  retiredAt?: Date;

  createdAt!: Date;
  updatedAt!: Date;
}

export type ExportFeedRecord = ExportFeed & { _id: Types.ObjectId };

export const ExportFeedSchema = SchemaFactory.createForClass(ExportFeed);
ExportFeedSchema.index({ tokenHash: 1 }, { unique: true });
// One active feed per destination; a retired one does not stop the destination being recreated.
// MongoDB rejects `$exists: false` in partial indexes; `null` equality also matches the absent field.
ExportFeedSchema.index(
  { organizationId: 1, propertyId: 1, destination: 1 },
  { unique: true, partialFilterExpression: { retiredAt: null } },
);
// Removes retired feeds a day after the grace period (documents without retiredAt are ignored).
ExportFeedSchema.index({ retiredAt: 1 }, { expireAfterSeconds: RETIRED_FEED_RETENTION_SECONDS });
