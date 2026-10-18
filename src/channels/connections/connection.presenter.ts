import type { ChannelConnection as ChannelConnectionDto, SyncError } from '@stayledger/contracts';
import type { ChannelConnectionRecord, StoredSyncError } from '../schemas/connection.schema.js';
import { effectiveHealth } from '../sync/sync-policy.js';

export function toSyncErrorDto(error: StoredSyncError | null | undefined): SyncError | null {
  if (!error) return null;
  return {
    code: error.code,
    message: error.message,
    at: error.at.toISOString(),
    ...(error.httpStatus !== null && error.httpStatus !== undefined
      ? { httpStatus: error.httpStatus }
      : {}),
  };
}

/** API shape of a connection. The feed URL (a bearer secret) is never part of it. */
export function toConnectionDto(record: ChannelConnectionRecord, now: Date): ChannelConnectionDto {
  return {
    id: record._id.toHexString(),
    propertyId: record.propertyId.toHexString(),
    channel: record.channel,
    label: record.label,
    urlHint: record.urlHint,
    health: effectiveHealth(record, now),
    paused: record.paused,
    isDemo: record.isDemo,
    lastSyncAt: record.lastSyncAt?.toISOString() ?? null,
    lastSuccessAt: record.lastSuccessAt?.toISOString() ?? null,
    nextSyncAt: record.paused ? null : record.nextSyncAt.toISOString(),
    lastError: toSyncErrorDto(record.lastError),
    consecutiveFailures: record.consecutiveFailures,
    eventCount: record.eventCount,
    createdAt: record.createdAt.toISOString(),
  };
}
