import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, type Types } from 'mongoose';
import { COLLECTIONS } from '../database/collections.js';
import { schemaOptions } from '../database/schema-options.js';

/**
 * Server-side session. The browser holds only a random token in an httpOnly
 * cookie; we store its SHA-256 hash, so a database leak does not leak usable
 * sessions. Expired sessions are removed by a TTL index.
 */
@Schema(schemaOptions(COLLECTIONS.sessions))
export class Session {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  userId!: Types.ObjectId;

  @Prop({ required: true })
  tokenHash!: string;

  /** Absolute expiry. */
  @Prop({ type: Date, required: true })
  expiresAt!: Date;

  /** Sliding activity timestamp, updated at most every few minutes. */
  @Prop({ type: Date, required: true })
  lastSeenAt!: Date;

  @Prop({ type: String, default: null, maxlength: 300 })
  userAgent!: string | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type SessionRecord = Session & { _id: Types.ObjectId };

export const SessionSchema = SchemaFactory.createForClass(Session);
SessionSchema.index({ tokenHash: 1 }, { unique: true });
SessionSchema.index({ userId: 1, lastSeenAt: -1 });
SessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
