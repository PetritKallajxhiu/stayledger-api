import type { ExportFeed as ExportFeedDto } from '@stayledger/contracts';
import type { ExportFeedRecord } from '../schemas/export-feed.schema.js';

/** `url` is the full secret feed URL rebuilt from the encrypted token, or `null` when withheld. */
export function toExportFeedDto(record: ExportFeedRecord, url: string | null): ExportFeedDto {
  return {
    id: record._id.toHexString(),
    propertyId: record.propertyId.toHexString(),
    destination: record.destination,
    includeBlocks: record.includeBlocks,
    url,
    lastAccessedAt: record.lastAccessedAt?.toISOString() ?? null,
    accessCount: record.accessCount,
    createdAt: record.createdAt.toISOString(),
  };
}
