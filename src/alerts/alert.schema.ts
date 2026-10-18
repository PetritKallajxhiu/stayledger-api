import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  ALERT_SEVERITIES,
  ALERT_STATUSES,
  ALERT_TYPES,
  type AlertSeverity,
  type AlertStatus,
  type AlertType,
} from '@stayledger/contracts';
import { Schema as MongooseSchema, type Types } from 'mongoose';
import { COLLECTIONS } from '../database/collections.js';
import { schemaOptions } from '../database/schema-options.js';

@Schema({ _id: false, versionKey: false })
export class AlertAcknowledgement {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  id!: Types.ObjectId;

  @Prop({ required: true })
  name!: string;
}

/**
 * Stateful alert. `key` identifies the underlying condition (e.g.
 * `feed_failing:<connectionId>`), so repeated detections update one alert
 * instead of creating duplicates, and the alert resolves when the condition clears.
 */
@Schema(schemaOptions(COLLECTIONS.alerts))
export class Alert {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  organizationId!: Types.ObjectId;

  @Prop({ required: true })
  key!: string;

  @Prop({ type: String, enum: ALERT_TYPES, required: true })
  type!: AlertType;

  @Prop({ type: String, enum: ALERT_SEVERITIES, required: true })
  severity!: AlertSeverity;

  @Prop({ type: String, enum: ALERT_STATUSES, required: true })
  status!: AlertStatus;

  /** True while open or acknowledged; drives the uniqueness of live alerts per key. */
  @Prop({ required: true })
  active!: boolean;

  @Prop({ required: true, maxlength: 200 })
  title!: string;

  @Prop({ required: true, maxlength: 1000 })
  message!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, default: null })
  propertyId!: Types.ObjectId | null;

  @Prop({ type: MongooseSchema.Types.ObjectId, default: null })
  connectionId!: Types.ObjectId | null;

  @Prop({ type: MongooseSchema.Types.ObjectId, default: null })
  conflictId!: Types.ObjectId | null;

  @Prop({ type: SchemaFactory.createForClass(AlertAcknowledgement), default: null })
  acknowledgedBy!: AlertAcknowledgement | null;

  @Prop({ type: Date, default: null })
  resolvedAt!: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type AlertRecord = Alert & { _id: Types.ObjectId };

export const AlertSchema = SchemaFactory.createForClass(Alert);
AlertSchema.index(
  { organizationId: 1, key: 1 },
  { unique: true, partialFilterExpression: { active: true } },
);
AlertSchema.index({ organizationId: 1, active: 1, severity: 1, createdAt: -1 });
AlertSchema.index({ organizationId: 1, createdAt: -1 });
