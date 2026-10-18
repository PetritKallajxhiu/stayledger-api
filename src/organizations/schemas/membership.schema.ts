import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ROLES, type Role } from '@stayledger/contracts';
import { Schema as MongooseSchema, type Types } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';
import { schemaOptions } from '../../database/schema-options.js';

/** A user's role in an organization. The unique index allows one membership per user and organization. */
@Schema(schemaOptions(COLLECTIONS.memberships))
export class Membership {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  organizationId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  userId!: Types.ObjectId;

  @Prop({ type: String, enum: ROLES, required: true })
  role!: Role;

  createdAt!: Date;
  updatedAt!: Date;
}

export type MembershipRecord = Membership & { _id: Types.ObjectId };

export const MembershipSchema = SchemaFactory.createForClass(Membership);
MembershipSchema.index({ organizationId: 1, userId: 1 }, { unique: true });
MembershipSchema.index({ userId: 1 });
