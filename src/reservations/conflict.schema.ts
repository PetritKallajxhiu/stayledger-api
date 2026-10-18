import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  type BookingChannel,
  CONFLICT_STATUSES,
  CONFLICT_TYPES,
  type ConflictStatus,
  type ConflictType,
} from '@stayledger/contracts';
import { Schema as MongooseSchema, type Types } from 'mongoose';
import { COLLECTIONS } from '../database/collections.js';
import { schemaOptions } from '../database/schema-options.js';

/**
 * An overlap between two entries on the same property. `key` is the two
 * reservation ids sorted and joined (`a:b`), so re-detection is idempotent.
 */
@Schema(schemaOptions(COLLECTIONS.conflicts))
export class Conflict {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  organizationId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  propertyId!: Types.ObjectId;

  @Prop({ required: true })
  key!: string;

  @Prop({ type: String, enum: CONFLICT_TYPES, required: true })
  type!: ConflictType;

  @Prop({ type: String, enum: ['critical', 'warning'], required: true })
  severity!: 'critical' | 'warning';

  @Prop({ type: String, enum: CONFLICT_STATUSES, required: true })
  status!: ConflictStatus;

  @Prop({ type: [MongooseSchema.Types.ObjectId], required: true })
  reservationIds!: Types.ObjectId[];

  @Prop({ type: [String], required: true })
  channels!: (BookingChannel | null)[];

  @Prop({ required: true })
  overlapStart!: string;

  @Prop({ required: true })
  overlapEnd!: string;

  @Prop({ required: true })
  nights!: number;

  @Prop({ type: Date, required: true })
  detectedAt!: Date;

  @Prop({ type: Date, default: null })
  resolvedAt!: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type ConflictRecord = Conflict & { _id: Types.ObjectId };

export const ConflictSchema = SchemaFactory.createForClass(Conflict);
ConflictSchema.index({ organizationId: 1, key: 1 }, { unique: true });
ConflictSchema.index({ organizationId: 1, status: 1, propertyId: 1 });
// The hourly sweep for open conflicts whose overlap has ended, across workspaces.
ConflictSchema.index({ status: 1, overlapEnd: 1 });
