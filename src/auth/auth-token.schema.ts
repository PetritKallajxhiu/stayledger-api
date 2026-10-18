import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { NAME_MAX_LENGTH } from '@stayledger/contracts';
import { Schema as MongooseSchema, type Types } from 'mongoose';
import { COLLECTIONS } from '../database/collections.js';
import { schemaOptions } from '../database/schema-options.js';

export const AUTH_TOKEN_PURPOSES = ['verify_email', 'reset_password'] as const;
export type AuthTokenPurpose = (typeof AUTH_TOKEN_PURPOSES)[number];

/** The sign-up a verification link confirms. */
@Schema({ _id: false, versionKey: false })
export class PendingSignUp {
  @Prop({ required: true, trim: true, maxlength: NAME_MAX_LENGTH })
  name!: string;

  @Prop({ required: true })
  passwordHash!: string;
}

/** Single-use, expiring token sent by email. Only the hash is stored. */
@Schema(schemaOptions(COLLECTIONS.authTokens))
export class AuthToken {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  userId!: Types.ObjectId;

  @Prop({ type: String, required: true, enum: AUTH_TOKEN_PURPOSES })
  purpose!: AuthTokenPurpose;

  @Prop({ required: true })
  tokenHash!: string;

  @Prop({ type: Date, required: true })
  expiresAt!: Date;

  @Prop({ type: Date, default: null })
  usedAt!: Date | null;

  /**
   * `verify_email` only: the name and password the account gets when this
   * link is followed, so only a sign-up whose link reached the inbox counts.
   */
  @Prop({ type: SchemaFactory.createForClass(PendingSignUp), default: null })
  signUp!: PendingSignUp | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type AuthTokenRecord = AuthToken & { _id: Types.ObjectId };

export const AuthTokenSchema = SchemaFactory.createForClass(AuthToken);
AuthTokenSchema.index({ tokenHash: 1 }, { unique: true });
AuthTokenSchema.index({ userId: 1, purpose: 1 });
AuthTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
