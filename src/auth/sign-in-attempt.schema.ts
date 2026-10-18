import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { Types } from 'mongoose';
import { COLLECTIONS } from '../database/collections.js';
import { schemaOptions } from '../database/schema-options.js';

/**
 * Password checks for one email address, driving the temporary lock after
 * repeated failures. Keyed by an HMAC of the normalised address rather than
 * the user, so unknown addresses lock exactly like registered ones (the lock
 * reveals nothing) and no address is stored in clear text.
 */
@Schema(schemaOptions(COLLECTIONS.signInAttempts))
export class SignInAttempt {
  @Prop({ required: true })
  key!: string;

  /** Password checks since the last success, counted before each check runs. */
  @Prop({ default: 0 })
  attempts!: number;

  /** Set by the check that reaches the limit, in the same write that counts it. */
  @Prop({ type: Date, default: null })
  lockedUntil!: Date | null;

  /** Removed by a TTL index after a quiet period; always later than `lockedUntil`. */
  @Prop({ type: Date, required: true })
  expiresAt!: Date;

  createdAt!: Date;
  updatedAt!: Date;
}

export type SignInAttemptRecord = SignInAttempt & { _id: Types.ObjectId };

export const SignInAttemptSchema = SchemaFactory.createForClass(SignInAttempt);
SignInAttemptSchema.index({ key: 1 }, { unique: true });
SignInAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
