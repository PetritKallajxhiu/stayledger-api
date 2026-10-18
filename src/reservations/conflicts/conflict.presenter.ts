import type { Conflict as ConflictDto } from '@stayledger/contracts';
import type { ConflictRecord } from '../conflict.schema.js';

export function toConflictDto(conflict: ConflictRecord): ConflictDto {
  const [first, second] = conflict.reservationIds;
  const [firstChannel = null, secondChannel = null] = conflict.channels;
  if (!first || !second) {
    throw new Error(`Conflict ${conflict._id.toHexString()} does not reference two entries`);
  }
  return {
    id: conflict._id.toHexString(),
    propertyId: conflict.propertyId.toHexString(),
    type: conflict.type,
    severity: conflict.severity,
    status: conflict.status,
    reservationIds: [first.toHexString(), second.toHexString()],
    channels: [firstChannel, secondChannel],
    overlapStart: conflict.overlapStart,
    overlapEnd: conflict.overlapEnd,
    nights: conflict.nights,
    detectedAt: conflict.detectedAt.toISOString(),
    resolvedAt: conflict.resolvedAt?.toISOString() ?? null,
  };
}
