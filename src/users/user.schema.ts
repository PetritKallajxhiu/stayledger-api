import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { NAME_MAX_LENGTH } from '@stayledger/contracts';
import type { HydratedDocument, Types } from 'mongoose';
import { COLLECTIONS } from '../database/collections.js';
import { schemaOptions } from '../database/schema-options.js';

@Schema(schemaOptions(COLLECTIONS.users))
export class User {
  /** Normalised: trimmed and lower-cased. */
  @Prop({ required: true, lowercase: true, trim: true, maxlength: 254 })
  email!: string;

  @Prop({ required: true, trim: true, maxlength: NAME_MAX_LENGTH })
  name!: string;

  @Prop({ required: true })
  passwordHash!: string;

  @Prop({ type: Date, default: null })
  emailVerifiedAt!: Date | null;

  @Prop({ default: false })
  isPlatformAdmin!: boolean;

  @Prop({ type: Date, default: null })
  lastLoginAt!: Date | null;

  @Prop({ type: Date, default: null })
  passwordChangedAt!: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type UserDocument = HydratedDocument<User>;
export type UserRecord = User & { _id: Types.ObjectId };

export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index({ email: 1 }, { unique: true });
