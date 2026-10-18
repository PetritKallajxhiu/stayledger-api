import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { SessionUser } from '@stayledger/contracts';
import type { Model } from 'mongoose';
import type { AuthenticatedUser } from '../common/http/request-context.js';
import { toObjectId } from '../common/mongo/object-id.js';
import { User, type UserRecord } from './user.schema.js';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function toSessionUser(user: UserRecord): SessionUser {
  return {
    id: user._id.toHexString(),
    email: user.email,
    name: user.name,
    emailVerified: user.emailVerifiedAt !== null,
    isPlatformAdmin: user.isPlatformAdmin,
    createdAt: user.createdAt.toISOString(),
  };
}

export function toAuthenticatedUser(user: UserRecord): AuthenticatedUser {
  return {
    id: user._id.toHexString(),
    email: user.email,
    name: user.name,
    emailVerified: user.emailVerifiedAt !== null,
    isPlatformAdmin: user.isPlatformAdmin,
  };
}

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private readonly users: Model<User>) {}

  findByEmail(email: string): Promise<UserRecord | null> {
    return this.users.findOne({ email: normalizeEmail(email) }).lean<UserRecord>();
  }

  findById(id: string): Promise<UserRecord | null> {
    return this.users.findById(toObjectId(id)).lean<UserRecord>();
  }

  findManyByIds(ids: string[]): Promise<UserRecord[]> {
    return this.users.find({ _id: { $in: ids.map(toObjectId) } }).lean<UserRecord[]>();
  }

  async create(input: { email: string; name: string; passwordHash: string }): Promise<UserRecord> {
    const created = await this.users.create({
      email: normalizeEmail(input.email),
      name: input.name.trim(),
      passwordHash: input.passwordHash,
    });
    return created.toObject<UserRecord>();
  }

  /**
   * Marks the email verified, together with the name and password of the
   * sign-up being confirmed, if any. Returns the user when this call verified
   * them, `null` when the address was already verified (nothing changes then).
   */
  markEmailVerified(
    id: string,
    at: Date,
    signUp?: { name: string; passwordHash: string },
  ): Promise<UserRecord | null> {
    return this.users
      .findOneAndUpdate(
        { _id: toObjectId(id), emailVerifiedAt: null },
        { $set: { emailVerifiedAt: at, ...signUp } },
        { returnDocument: 'after' },
      )
      .lean<UserRecord>();
  }

  /** While the address is unverified, a new sign-up replaces the name and password of earlier ones. */
  replaceUnverifiedSignUp(
    id: string,
    signUp: { name: string; passwordHash: string },
  ): Promise<UserRecord | null> {
    return this.users
      .findOneAndUpdate(
        { _id: toObjectId(id), emailVerifiedAt: null },
        { $set: { name: signUp.name.trim(), passwordHash: signUp.passwordHash } },
        { returnDocument: 'after' },
      )
      .lean<UserRecord>();
  }

  async updateProfile(id: string, changes: { name?: string }): Promise<UserRecord | null> {
    const set: Partial<User> = {};
    if (changes.name !== undefined) set.name = changes.name.trim();
    return this.users
      .findByIdAndUpdate(toObjectId(id), { $set: set }, { returnDocument: 'after' })
      .lean<UserRecord>();
  }

  async setPassword(id: string, passwordHash: string, at: Date): Promise<void> {
    await this.users.updateOne(
      { _id: toObjectId(id) },
      { $set: { passwordHash, passwordChangedAt: at } },
    );
  }

  /**
   * Sets the password from a reset link and confirms the address (the link
   * proved it) in one write, so a sign-up for the still unverified address
   * cannot slip in between and replace the new password.
   */
  async resetPassword(id: string, passwordHash: string, at: Date): Promise<void> {
    await this.users.updateOne(
      { _id: toObjectId(id) },
      [
        {
          $set: {
            // Argon2 hashes start with "$", which a pipeline would read as a field path.
            passwordHash: { $literal: passwordHash },
            passwordChangedAt: at,
            emailVerifiedAt: { $ifNull: ['$emailVerifiedAt', at] },
          },
        },
      ],
      { updatePipeline: true },
    );
  }

  async recordSuccessfulSignIn(id: string, at: Date): Promise<void> {
    await this.users.updateOne({ _id: toObjectId(id) }, { $set: { lastLoginAt: at } });
  }
}
