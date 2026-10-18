import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { CryptoService } from '../common/crypto/crypto.service.js';
import { Clock } from '../common/time/clock.js';
import { normalizeEmail } from '../users/users.service.js';
import { SignInAttempt, type SignInAttemptRecord } from './sign-in-attempt.schema.js';

/** Failed password checks before a temporary lock. */
export const LOCKOUT_THRESHOLD = 5;
export const LOCKOUT_MS = 15 * 60_000;
/** Attempts are forgotten after a day without any. */
const RETENTION_MS = 24 * 3_600_000;

/** A password check reserved against an address's limit. */
export interface ReservedCheck {
  /** This check used up the address's last attempt and locked it, unless the password is correct. */
  locks: boolean;
}

/**
 * The per-address brute-force limit shared by sign-in, password change and
 * email verification.
 *
 * A check is reserved atomically *before* the (slow) password verification
 * runs and counts as failed until a correct password clears the count, so a
 * burst of concurrent guesses gets at most {@link LOCKOUT_THRESHOLD} checks
 * between two successes. The reservation that reaches the threshold sets the
 * lock in the same write: the lock always expires, even when the request
 * holding that check never finishes (a database error, a crash).
 */
@Injectable()
export class SignInAttemptsService {
  constructor(
    @InjectModel(SignInAttempt.name) private readonly attempts: Model<SignInAttempt>,
    private readonly crypto: CryptoService,
    private readonly clock: Clock,
  ) {}

  /** Reserves one password check for `email`; `null` while the address is locked. */
  async reserve(email: string): Promise<ReservedCheck | null> {
    const key = this.keyFor(email);
    const now = this.clock.now();
    await this.attempts.updateOne(
      { key },
      {
        $setOnInsert: { attempts: 0, lockedUntil: null },
        $set: { expiresAt: new Date(now.getTime() + RETENTION_MS) },
      },
      { upsert: true },
    );
    // A lock that has run out starts a new round.
    await this.attempts.updateOne(
      { key, lockedUntil: { $lte: now } },
      { $set: { attempts: 0, lockedUntil: null } },
    );
    const reserved = await this.attempts
      .findOneAndUpdate(
        { key, lockedUntil: null, attempts: { $lt: LOCKOUT_THRESHOLD } },
        [
          { $set: { attempts: { $add: ['$attempts', 1] } } },
          {
            $set: {
              lockedUntil: {
                $cond: [
                  { $gte: ['$attempts', LOCKOUT_THRESHOLD] },
                  new Date(now.getTime() + LOCKOUT_MS),
                  null,
                ],
              },
            },
          },
        ],
        { returnDocument: 'after', updatePipeline: true },
      )
      .lean<SignInAttemptRecord>();
    return reserved ? { locks: reserved.lockedUntil !== null } : null;
  }

  /** Forgets earlier failures and lifts any lock: after a correct password, a reset or verification. */
  async clear(email: string): Promise<void> {
    await this.attempts.updateOne(
      { key: this.keyFor(email) },
      { $set: { attempts: 0, lockedUntil: null } },
    );
  }

  private keyFor(email: string): string {
    return this.crypto.fingerprint(`sign-in:${normalizeEmail(email)}`);
  }
}
