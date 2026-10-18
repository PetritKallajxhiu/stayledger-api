import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  PROPERTY_NAME_MAX_LENGTH,
  PROPERTY_STATUSES,
  type PropertyStatus,
  UNIT_TYPES,
  type UnitType,
} from '@stayledger/contracts';
import { Schema as MongooseSchema, type Types } from 'mongoose';
import { COLLECTIONS } from '../database/collections.js';
import { schemaOptions } from '../database/schema-options.js';

@Schema({ _id: false, versionKey: false })
export class PropertyAddress {
  @Prop({ type: String, default: null, trim: true, maxlength: 200 })
  line1!: string | null;

  @Prop({ required: true, trim: true, maxlength: 120 })
  city!: string;

  @Prop({ type: String, default: null, trim: true, maxlength: 120 })
  region!: string | null;

  @Prop({ type: String, default: null, trim: true, maxlength: 20 })
  postalCode!: string | null;

  /** ISO 3166-1 alpha-2. */
  @Prop({ required: true, uppercase: true, minlength: 2, maxlength: 2 })
  country!: string;
}

/** A rentable unit. Calendar connections, reservations and compliance settings hang off it. */
@Schema(schemaOptions(COLLECTIONS.properties))
export class Property {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  organizationId!: Types.ObjectId;

  @Prop({ required: true, trim: true, maxlength: PROPERTY_NAME_MAX_LENGTH })
  name!: string;

  @Prop({ type: String, default: null, trim: true, maxlength: 40 })
  nickname!: string | null;

  @Prop({ type: SchemaFactory.createForClass(PropertyAddress), required: true })
  address!: PropertyAddress;

  /** IANA time zone; stay dates are property-local. */
  @Prop({ required: true })
  timezone!: string;

  @Prop({ type: String, enum: UNIT_TYPES, required: true })
  unitType!: UnitType;

  @Prop({ type: Number, default: null, min: 0, max: 100 })
  bedrooms!: number | null;

  @Prop({ type: Number, default: null, min: 1, max: 100 })
  maxGuests!: number | null;

  @Prop({ required: true })
  color!: string;

  @Prop({ type: String, enum: PROPERTY_STATUSES, required: true, default: 'active' })
  status!: PropertyStatus;

  @Prop({ type: Date, default: null })
  archivedAt!: Date | null;

  /** Created by the demo-data loader; removed with it. */
  @Prop({ default: false })
  isDemo!: boolean;

  createdAt!: Date;
  updatedAt!: Date;
}

export type PropertyRecord = Property & { _id: Types.ObjectId };

export const PropertySchema = SchemaFactory.createForClass(Property);
PropertySchema.index({ organizationId: 1, status: 1, name: 1 });
PropertySchema.index({ organizationId: 1, createdAt: -1 });
