import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ACTIVITY_TYPES, type ActivityType } from '@stayledger/contracts';
import { Schema as MongooseSchema, type Types } from 'mongoose';
import { COLLECTIONS } from '../database/collections.js';
import { schemaOptions } from '../database/schema-options.js';

/** Activity is kept for 400 days, then expires. */
export const ACTIVITY_RETENTION_SECONDS = 400 * 86_400;

@Schema({ _id: false, versionKey: false })
export class ActivityActor {
  @Prop({ type: String, enum: ['user', 'system'], required: true })
  type!: 'user' | 'system';

  @Prop({ type: MongooseSchema.Types.ObjectId, default: null })
  id!: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  name!: string | null;
}

@Schema({ _id: false, versionKey: false })
export class ActivityEntity {
  @Prop({ type: String, required: true })
  type!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  id!: Types.ObjectId;
}

/** Append-only audit trail of changes in an organization. */
@Schema(schemaOptions(COLLECTIONS.activity, { timestamps: { createdAt: true, updatedAt: false } }))
export class ActivityEvent {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  organizationId!: Types.ObjectId;

  @Prop({ type: String, enum: ACTIVITY_TYPES, required: true })
  type!: ActivityType;

  @Prop({ type: SchemaFactory.createForClass(ActivityActor), required: true })
  actor!: ActivityActor;

  @Prop({ required: true, maxlength: 500 })
  summary!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, default: null })
  propertyId!: Types.ObjectId | null;

  @Prop({ type: SchemaFactory.createForClass(ActivityEntity), default: null })
  entity!: ActivityEntity | null;

  createdAt!: Date;
}

export type ActivityEventRecord = ActivityEvent & { _id: Types.ObjectId };

export const ActivityEventSchema = SchemaFactory.createForClass(ActivityEvent);
ActivityEventSchema.index({ organizationId: 1, createdAt: -1 });
ActivityEventSchema.index({ organizationId: 1, propertyId: 1, createdAt: -1 });
ActivityEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: ACTIVITY_RETENTION_SECONDS });
