import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  CHANNEL_KEYS,
  type ChannelKey,
  SYNC_RUN_STATUSES,
  SYNC_TRIGGERS,
  type SyncRunStatus,
  type SyncTrigger,
} from '@stayledger/contracts';
import { Schema as MongooseSchema, type Types } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';
import { schemaOptions } from '../../database/schema-options.js';
import { type StoredSyncError, StoredSyncErrorSchema } from './connection.schema.js';

/** Sync history is kept for 90 days. */
export const SYNC_RUN_RETENTION_SECONDS = 90 * 86_400;

@Schema({ _id: false, versionKey: false })
export class SyncRunStats {
  @Prop({ default: 0 }) events!: number;
  @Prop({ default: 0 }) added!: number;
  @Prop({ default: 0 }) updated!: number;
  @Prop({ default: 0 }) cancelled!: number;
  @Prop({ default: 0 }) unchanged!: number;
  @Prop({ default: 0 }) ignored!: number;
}

/** One fetch-and-import attempt for a calendar connection. */
@Schema(schemaOptions(COLLECTIONS.syncRuns, { timestamps: { createdAt: true, updatedAt: false } }))
export class SyncRun {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  organizationId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  connectionId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  propertyId!: Types.ObjectId;

  @Prop({ type: String, enum: CHANNEL_KEYS, required: true })
  channel!: ChannelKey;

  @Prop({ type: String, enum: SYNC_TRIGGERS, required: true })
  trigger!: SyncTrigger;

  @Prop({ type: String, enum: SYNC_RUN_STATUSES, required: true })
  status!: SyncRunStatus;

  @Prop({ type: Date, required: true })
  startedAt!: Date;

  @Prop({ type: Date, required: true })
  finishedAt!: Date;

  @Prop({ required: true })
  durationMs!: number;

  @Prop({ type: Number, default: null })
  httpStatus!: number | null;

  @Prop({ type: SchemaFactory.createForClass(SyncRunStats), required: true })
  stats!: SyncRunStats;

  @Prop({ type: StoredSyncErrorSchema, default: null })
  error!: StoredSyncError | null;

  createdAt!: Date;
}

export type SyncRunRecord = SyncRun & { _id: Types.ObjectId };

export const SyncRunSchema = SchemaFactory.createForClass(SyncRun);
SyncRunSchema.index({ organizationId: 1, startedAt: -1 });
SyncRunSchema.index({ organizationId: 1, connectionId: 1, startedAt: -1 });
SyncRunSchema.index({ createdAt: 1 }, { expireAfterSeconds: SYNC_RUN_RETENTION_SECONDS });
