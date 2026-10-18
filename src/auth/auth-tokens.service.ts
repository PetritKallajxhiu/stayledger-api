import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { CryptoService } from '../common/crypto/crypto.service.js';
import { toObjectId } from '../common/mongo/object-id.js';
import { Clock } from '../common/time/clock.js';
import {
  AuthToken,
  type AuthTokenPurpose,
  type AuthTokenRecord,
  type PendingSignUp,
} from './auth-token.schema.js';

export const TOKEN_TTL_MS: Readonly<Record<AuthTokenPurpose, number>> = {
  verify_email: 24 * 3_600_000,
  reset_password: 3_600_000,
};

@Injectable()
export class AuthTokensService {
  constructor(
    @InjectModel(AuthToken.name) private readonly tokens: Model<AuthToken>,
    private readonly crypto: CryptoService,
    private readonly clock: Clock,
  ) {}

  /** Issues a new token and invalidates earlier unused tokens with the same purpose. */
  async issue(
    userId: string,
    purpose: AuthTokenPurpose,
    signUp: PendingSignUp | null = null,
  ): Promise<string> {
    const token = this.crypto.token(32);
    await this.discardPending(userId, purpose);
    await this.tokens.create({
      userId: toObjectId(userId),
      purpose,
      tokenHash: this.crypto.hashToken(token),
      expiresAt: new Date(this.clock.now().getTime() + TOKEN_TTL_MS[purpose]),
      signUp,
    });
    return token;
  }

  /** Invalidates the user's unused tokens with this purpose. */
  async discardPending(userId: string, purpose: AuthTokenPurpose): Promise<void> {
    await this.tokens.deleteMany({ userId: toObjectId(userId), purpose, usedAt: null });
  }

  /** Looks a token up without using it. */
  find(token: string, purpose: AuthTokenPurpose): Promise<AuthTokenRecord | null> {
    return this.tokens
      .findOne({
        tokenHash: this.crypto.hashToken(token),
        purpose,
        usedAt: null,
        expiresAt: { $gt: this.clock.now() },
      })
      .lean<AuthTokenRecord>();
  }

  /** Atomically marks the token used; returns it, or `null` when invalid, expired or already used. */
  consume(token: string, purpose: AuthTokenPurpose): Promise<AuthTokenRecord | null> {
    const now = this.clock.now();
    return this.tokens
      .findOneAndUpdate(
        { tokenHash: this.crypto.hashToken(token), purpose, usedAt: null, expiresAt: { $gt: now } },
        { $set: { usedAt: now } },
        { returnDocument: 'after' },
      )
      .lean<AuthTokenRecord>();
  }
}
