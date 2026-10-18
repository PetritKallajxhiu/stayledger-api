import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { SessionInfo } from '@stayledger/contracts';
import type { Model } from 'mongoose';
import { CryptoService } from '../common/crypto/crypto.service.js';
import { toObjectId } from '../common/mongo/object-id.js';
import { Clock } from '../common/time/clock.js';
import { AppConfig } from '../config/app-config.js';
import { Session, type SessionRecord } from './session.schema.js';

const DAY_MS = 86_400_000;
/** Avoid a write on every request: refresh `lastSeenAt` at most this often. */
const TOUCH_INTERVAL_MS = 5 * 60_000;

export interface IssuedSession {
  token: string;
  session: SessionRecord;
}

@Injectable()
export class SessionsService {
  constructor(
    @InjectModel(Session.name) private readonly sessions: Model<Session>,
    private readonly crypto: CryptoService,
    private readonly config: AppConfig,
    private readonly clock: Clock,
  ) {}

  get ttlMs(): number {
    return this.config.get('SESSION_TTL_DAYS') * DAY_MS;
  }

  async issue(userId: string, userAgent: string | undefined): Promise<IssuedSession> {
    const now = this.clock.now();
    const token = this.crypto.token(32);
    const created = await this.sessions.create({
      userId: toObjectId(userId),
      tokenHash: this.crypto.hashToken(token),
      expiresAt: new Date(now.getTime() + this.ttlMs),
      lastSeenAt: now,
      userAgent: userAgent?.slice(0, 300) ?? null,
    });
    return { token, session: created.toObject<SessionRecord>() };
  }

  /** Returns the live session for a raw cookie token, or `null` if unknown, expired or idle too long. */
  async validate(token: string): Promise<SessionRecord | null> {
    if (!token || token.length > 128) return null;
    const session = await this.sessions
      .findOne({ tokenHash: this.crypto.hashToken(token) })
      .lean<SessionRecord>();
    if (!session) return null;

    const now = this.clock.now();
    const idleLimit = this.config.get('SESSION_IDLE_DAYS') * DAY_MS;
    if (session.expiresAt <= now || now.getTime() - session.lastSeenAt.getTime() > idleLimit) {
      await this.sessions.deleteOne({ _id: session._id });
      return null;
    }
    if (now.getTime() - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
      await this.sessions.updateOne({ _id: session._id }, { $set: { lastSeenAt: now } });
    }
    return session;
  }

  async revoke(sessionId: string): Promise<void> {
    await this.sessions.deleteOne({ _id: toObjectId(sessionId) });
  }

  /** Revokes one of the user's sessions; returns false if it is not theirs. */
  async revokeForUser(userId: string, sessionId: string): Promise<boolean> {
    const result = await this.sessions.deleteOne({
      _id: toObjectId(sessionId),
      userId: toObjectId(userId),
    });
    return result.deletedCount === 1;
  }

  async revokeAllForUser(userId: string, exceptSessionId?: string): Promise<void> {
    await this.sessions.deleteMany({
      userId: toObjectId(userId),
      ...(exceptSessionId ? { _id: { $ne: toObjectId(exceptSessionId) } } : {}),
    });
  }

  async list(userId: string, currentSessionId: string): Promise<SessionInfo[]> {
    const sessions = await this.sessions
      .find({ userId: toObjectId(userId), expiresAt: { $gt: this.clock.now() } })
      .sort({ lastSeenAt: -1 })
      .limit(50)
      .lean<SessionRecord[]>();
    return sessions.map((s) => ({
      id: s._id.toHexString(),
      createdAt: s.createdAt.toISOString(),
      lastSeenAt: s.lastSeenAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
      device: describeUserAgent(s.userAgent),
      current: s._id.toHexString() === currentSessionId,
    }));
  }
}

/** Coarse, human-readable device label; we deliberately do not store IP addresses. */
export function describeUserAgent(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /Firefox\//.test(userAgent)
      ? 'Firefox'
      : /Chrome\//.test(userAgent)
        ? 'Chrome'
        : /Safari\//.test(userAgent)
          ? 'Safari'
          : 'Browser';
  const os = /iPhone|iPad/.test(userAgent)
    ? 'iOS'
    : /Android/.test(userAgent)
      ? 'Android'
      : /Mac OS X/.test(userAgent)
        ? 'macOS'
        : /Windows/.test(userAgent)
          ? 'Windows'
          : /Linux/.test(userAgent)
            ? 'Linux'
            : 'unknown OS';
  return `${browser} on ${os}`;
}
