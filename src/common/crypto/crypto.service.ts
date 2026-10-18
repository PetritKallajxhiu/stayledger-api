import { Injectable } from '@nestjs/common';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { AppConfig } from '../../config/app-config.js';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const VERSION = 'v1';

/**
 * Secret handling for stored credentials (calendar feed URLs, export tokens).
 *
 * - `encrypt`/`decrypt`: AES-256-GCM with a per-record random IV. The
 *   associated data binds a ciphertext to its tenant, so a value copied into
 *   another organization's document fails to decrypt.
 * - `fingerprint`: keyed HMAC for equality lookups without decrypting.
 * - `token`/`hashToken`: random bearer tokens stored only as SHA-256 hashes.
 *
 * The key format is versioned (`v1.`) so keys can be rotated later; a KMS can
 * replace the environment key without changing callers.
 */
@Injectable()
export class CryptoService {
  private readonly encryptionKey: Buffer;
  private readonly hmacKey: Buffer;

  constructor(config: AppConfig) {
    this.encryptionKey = Buffer.from(config.get('DATA_ENCRYPTION_KEY'), 'base64').subarray(0, 32);
    this.hmacKey = Buffer.from(config.get('DATA_HMAC_KEY'), 'base64');
  }

  encrypt(plaintext: string, associatedData: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.encryptionKey, iv);
    cipher.setAAD(Buffer.from(associatedData, 'utf8'));
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [
      VERSION,
      iv.toString('base64url'),
      ciphertext.toString('base64url'),
      tag.toString('base64url'),
    ].join('.');
  }

  decrypt(payload: string, associatedData: string): string {
    const [version, iv, ciphertext, tag] = payload.split('.');
    if (version !== VERSION || !iv || !ciphertext || !tag) {
      throw new Error('Unsupported encrypted payload format');
    }
    const decipher = createDecipheriv(ALGORITHM, this.encryptionKey, Buffer.from(iv, 'base64url'));
    decipher.setAAD(Buffer.from(associatedData, 'utf8'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertext, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  }

  /** Deterministic keyed fingerprint, hex. Safe to index; useless without the key. */
  fingerprint(value: string): string {
    return createHmac('sha256', this.hmacKey).update(value, 'utf8').digest('hex');
  }

  /** URL-safe random token with `bytes` of entropy. */
  token(bytes = 32): string {
    return randomBytes(bytes).toString('base64url');
  }

  /** Storage form of a bearer token. Tokens have full entropy, so a fast hash is appropriate. */
  hashToken(token: string): string {
    return createHash('sha256').update(token, 'utf8').digest('hex');
  }

  safeEqual(a: string, b: string): boolean {
    const left = Buffer.from(a, 'utf8');
    const right = Buffer.from(b, 'utf8');
    return left.length === right.length && timingSafeEqual(left, right);
  }
}
