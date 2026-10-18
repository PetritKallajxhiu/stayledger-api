import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { JURISDICTION_CODES, type JurisdictionCode } from '@stayledger/contracts';
import { Schema as MongooseSchema, type Types } from 'mongoose';
import { COLLECTIONS } from '../database/collections.js';
import { schemaOptions } from '../database/schema-options.js';

/** Night-cap and registration settings for one property. Absent document = not tracked. */
@Schema(schemaOptions(COLLECTIONS.compliance))
export class PropertyCompliance {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  organizationId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  propertyId!: Types.ObjectId;

  @Prop({ type: String, enum: JURISDICTION_CODES, default: null })
  jurisdiction!: JurisdictionCode | null;

  @Prop({ type: Number, default: null, min: 1, max: 366 })
  capOverride!: number | null;

  @Prop({ type: String, default: null, trim: true, maxlength: 64 })
  registrationNumber!: string | null;

  /** Nights let this year before tracking started (entered by a member). */
  @Prop({ default: 0, min: 0, max: 366 })
  priorNights!: number;

  @Prop({ type: Number, default: null })
  priorNightsYear!: number | null;

  @Prop({ default: false })
  enforceInExportFeeds!: boolean;

  @Prop({ default: 2, min: 0, max: 30 })
  bufferNights!: number;

  @Prop({ default: false })
  isDemo!: boolean;

  createdAt!: Date;
  updatedAt!: Date;
}

export type PropertyComplianceRecord = PropertyCompliance & { _id: Types.ObjectId };

export const PropertyComplianceSchema = SchemaFactory.createForClass(PropertyCompliance);
PropertyComplianceSchema.index({ organizationId: 1, propertyId: 1 }, { unique: true });
