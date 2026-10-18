import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  CHANNEL_KEYS,
  CONNECTION_HEALTH,
  type ChannelKey,
  type ConnectionHealth,
  SYNC_ERROR_CODES,
  type SyncErrorCode,
} from '@stayledger/contracts';
import { Schema as MongooseSchema, type Types } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';
import { schemaOptions } from '../../database/schema-options.js';

@Schema({ _id: false, versionKey: false })
export class StoredSyncError {
  @Prop({ type: String, enum: SYNC_ERROR_CODES, required: true })
  code!: SyncErrorCode;

  @Prop({ required: true, maxlength: 500 })
  message!: string;

  @Prop({ type: Date, required: true })
  at!: Date;

  @Prop({ type: Number, default: null })
  httpStatus!: number | null;
}

export const StoredSyncErrorSchema = SchemaFactory.createForClass(StoredSyncError);

/**
 * An imported calendar feed (one platform listing → one property).
 *
 * The feed URL is a bearer secret: it is stored encrypted (AES-256-GCM, bound
 * to the organization) with an HMAC fingerprint for duplicate detection and a
 * non-secret hint for display. It is never returned by the API or logged.
 */
@Schema(schemaOptions(COLLECTIONS.connections))
export class ChannelConnection {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  organizationId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  propertyId!: Types.ObjectId;

  @Prop({ type: String, enum: CHANNEL_KEYS, required: true })
  channel!: ChannelKey;

  @Prop({ type: String, default: null, trim: true, maxlength: 80 })
  label!: string | null;

  @Prop({ required: true })
  urlEncrypted!: string;

  @Prop({ required: true })
  urlFingerprint!: string;

  /** e.g. `www.airbnb.com/…/7f3a.ics` */
  @Prop({ required: true, maxlength: 200 })
  urlHint!: string;

  /** Generated demo feed served in-process; never fetched over the network. */
  @Prop({ default: false })
  isDemo!: boolean;

  @Prop({ default: false })
  paused!: boolean;

  @Prop({ type: String, enum: CONNECTION_HEALTH, required: true, default: 'pending' })
  health!: ConnectionHealth;

  @Prop({ type: Date, default: null })
  lastSyncAt!: Date | null;

  @Prop({ type: Date, default: null })
  lastSuccessAt!: Date | null;

  /** When the scheduler should next fetch this feed. */
  @Prop({ type: Date, required: true })
  nextSyncAt!: Date;

  @Prop({ type: StoredSyncErrorSchema, default: null })
  lastError!: StoredSyncError | null;

  @Prop({ default: 0 })
  consecutiveFailures!: number;

  /** Events in the last successful fetch. */
  @Prop({ default: 0 })
  eventCount!: number;

  /** Future-dated events in the last successful fetch; used to spot feeds that suddenly empty. */
  @Prop({ default: 0 })
  futureEventCount!: number;

  /** Latest checkout date seen in the feed; disappearances beyond it are not cancellations. */
  @Prop({ type: String, default: null })
  horizonEnd!: string | null;

  /** Conditional-GET validators from the last successful fetch. */
  @Prop({ type: String, default: null })
  etag!: string | null;

  @Prop({ type: String, default: null })
  lastModified!: string | null;

  /** SHA-256 of the last processed body; identical bodies skip re-processing. */
  @Prop({ type: String, default: null })
  contentHash!: string | null;

  /** Scheduler lease: a worker owns the connection until this time. */
  @Prop({ type: Date, default: null })
  leaseUntil!: Date | null;

  @Prop({ type: String, default: null })
  leaseOwner!: string | null;

  @Prop({ type: Date, default: null })
  lastManualSyncAt!: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type ChannelConnectionRecord = ChannelConnection & { _id: Types.ObjectId };

export const ChannelConnectionSchema = SchemaFactory.createForClass(ChannelConnection);
ChannelConnectionSchema.index(
  { organizationId: 1, propertyId: 1, urlFingerprint: 1 },
  { unique: true },
);
ChannelConnectionSchema.index({ organizationId: 1, propertyId: 1, createdAt: 1 });
ChannelConnectionSchema.index({ paused: 1, nextSyncAt: 1 });
