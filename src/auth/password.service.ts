import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';

/**
 * Argon2id (the library default) with OWASP's recommended minimum parameters (19 MiB, t=2, p=1).
 * Re-evaluate on production hardware; parameters are encoded in each hash so
 * they can be raised later without invalidating existing passwords.
 */
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

/** Very common passwords that satisfy the length rule but are trivially guessable. */
const BLOCKLIST = new Set([
  'passwordpassword',
  'password1234',
  'password12345',
  'password123456',
  '123456789012',
  '1234567890123',
  'qwertyuiopas',
  'qwerty123456',
  'iloveyou1234',
  'letmein12345',
  'welcome12345',
  'administrator',
  'airbnbairbnb',
]);

@Injectable()
export class PasswordService {
  /** Hash of a random string, verified against when an account does not exist to equalise timing. */
  private dummyHash: Promise<string> | null = null;

  hash(password: string): Promise<string> {
    return hash(password, OPTIONS);
  }

  async verify(hashed: string, password: string): Promise<boolean> {
    try {
      return await verify(hashed, password);
    } catch {
      return false;
    }
  }

  /** Burns comparable CPU time for unknown accounts so response timing does not reveal them. */
  async verifyAgainstDummy(password: string): Promise<void> {
    this.dummyHash ??= this.hash('stayledger-timing-equaliser-not-a-real-password');
    await this.verify(await this.dummyHash, password);
  }

  /** Returns a reason when the password is too weak, beyond length checks done by validation. */
  weakness(password: string, context: { email: string; name: string }): string | null {
    const lowered = password.toLowerCase();
    if (BLOCKLIST.has(lowered))
      return 'This password is too common. Choose something less predictable.';
    if (/^(.)\1+$/.test(password)) return 'Avoid repeating a single character.';
    const localPart = context.email.split('@')[0]?.toLowerCase() ?? '';
    if (localPart.length >= 4 && lowered.includes(localPart))
      return 'Avoid using your email address in your password.';
    return null;
  }
}
