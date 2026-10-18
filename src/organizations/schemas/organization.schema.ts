import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ORGANIZATION_NAME_MAX_LENGTH, PLAN_TIERS, type PlanTier } from '@stayledger/contracts';
import { Schema as MongooseSchema, type Types } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';
import { schemaOptions } from '../../database/schema-options.js';

@Schema({ _id: false, versionKey: false })
export class OrganizationPlan {
  @Prop({ type: String, enum: PLAN_TIERS, required: true })
  tier!: PlanTier;

  @Prop({ type: Date, default: null })
  trialEndsAt!: Date | null;
}

const OrganizationPlanSchema = SchemaFactory.createForClass(OrganizationPlan);

/**
 * A workspace (tenant). Every tenant-owned document carries its
 * `organizationId`; membership decides who may read or change it.
 */
@Schema(schemaOptions(COLLECTIONS.organizations))
export class Organization {
  @Prop({ required: true, trim: true, maxlength: ORGANIZATION_NAME_MAX_LENGTH })
  name!: string;

  @Prop({ required: true, lowercase: true, trim: true })
  slug!: string;

  @Prop({ required: true })
  timezone!: string;

  @Prop({ required: true, uppercase: true, minlength: 2, maxlength: 2 })
  country!: string;

  @Prop({ type: OrganizationPlanSchema, required: true })
  plan!: OrganizationPlan;

  @Prop({ default: false })
  hasDemoData!: boolean;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  createdBy!: Types.ObjectId;

  createdAt!: Date;
  updatedAt!: Date;
}

export type OrganizationRecord = Organization & { _id: Types.ObjectId };

export const OrganizationSchema = SchemaFactory.createForClass(Organization);
OrganizationSchema.index({ slug: 1 }, { unique: true });
