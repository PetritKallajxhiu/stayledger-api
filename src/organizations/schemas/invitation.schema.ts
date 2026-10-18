import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  INVITATION_STATUSES,
  type InvitationStatus,
  ROLES,
  type Role,
} from '@stayledger/contracts';
import { Schema as MongooseSchema, type Types } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';
import { schemaOptions } from '../../database/schema-options.js';

/**
 * Invitation to join an organization. The emailed token is stored hashed and
 * can only be accepted by a signed-in user whose verified email matches.
 */
@Schema(schemaOptions(COLLECTIONS.invitations))
export class Invitation {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  organizationId!: Types.ObjectId;

  @Prop({ required: true, lowercase: true, trim: true, maxlength: 254 })
  email!: string;

  @Prop({ type: String, enum: ROLES, required: true })
  role!: Role;

  @Prop({ required: true })
  tokenHash!: string;

  /** Stored status; `expired` is derived at read time from `expiresAt`. */
  @Prop({ type: String, enum: INVITATION_STATUSES, required: true, default: 'pending' })
  status!: InvitationStatus;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  invitedBy!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  expiresAt!: Date;

  @Prop({ type: Date, default: null })
  acceptedAt!: Date | null;

  @Prop({ type: MongooseSchema.Types.ObjectId, default: null })
  acceptedBy!: Types.ObjectId | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type InvitationRecord = Invitation & { _id: Types.ObjectId };

export const InvitationSchema = SchemaFactory.createForClass(Invitation);
InvitationSchema.index({ tokenHash: 1 }, { unique: true });
InvitationSchema.index({ organizationId: 1, createdAt: -1 });
// One live invitation per address and organization.
InvitationSchema.index(
  { organizationId: 1, email: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } },
);
