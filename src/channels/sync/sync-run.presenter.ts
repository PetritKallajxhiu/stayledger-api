import type { SyncRun as SyncRunDto } from '@stayledger/contracts';
import { toSyncErrorDto } from '../connections/connection.presenter.js';
import type { SyncRunRecord } from '../schemas/sync-run.schema.js';

export function toSyncRunDto(record: SyncRunRecord): SyncRunDto {
  return {
    id: record._id.toHexString(),
    connectionId: record.connectionId.toHexString(),
    propertyId: record.propertyId.toHexString(),
    channel: record.channel,
    trigger: record.trigger,
    status: record.status,
    startedAt: record.startedAt.toISOString(),
    finishedAt: record.finishedAt.toISOString(),
    durationMs: record.durationMs,
    httpStatus: record.httpStatus,
    stats: {
      events: record.stats.events,
      added: record.stats.added,
      updated: record.stats.updated,
      cancelled: record.stats.cancelled,
      unchanged: record.stats.unchanged,
      ignored: record.stats.ignored,
    },
    error: toSyncErrorDto(record.error),
  };
}
