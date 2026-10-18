import type { Reservation as ReservationDto } from '@stayledger/contracts';
import type { ReservationRecord } from './reservation.schema.js';

/**
 * Maps a stored entry to the API shape. `openConflictIds` and `echo` come from
 * batch lookups (`ConflictsService.openConflictIdsByReservation`,
 * `EchoLookupService.echoIds`).
 */
export function toReservationDto(
  reservation: ReservationRecord,
  openConflictIds: readonly string[],
  echo: boolean,
): ReservationDto {
  return {
    id: reservation._id.toHexString(),
    propertyId: reservation.propertyId.toHexString(),
    kind: reservation.kind,
    status: reservation.status,
    source: reservation.source,
    channel: reservation.channel ?? null,
    checkIn: reservation.checkIn,
    checkOut: reservation.checkOut,
    nights: reservation.nights,
    guestName: reservation.guestName ?? null,
    guestCount: reservation.guestCount ?? null,
    externalRef: reservation.externalRef ?? null,
    feedSummary: reservation.feedSummary ?? null,
    notes: reservation.notes ?? null,
    blockReason: reservation.blockReason ?? null,
    connectionId: reservation.connectionId?.toHexString() ?? null,
    cancelledAt: reservation.cancelledAt?.toISOString() ?? null,
    cancellationReason: reservation.cancellationReason ?? null,
    firstSeenAt: reservation.firstSeenAt?.toISOString() ?? null,
    lastSeenAt: reservation.lastSeenAt?.toISOString() ?? null,
    openConflictIds: [...openConflictIds],
    // Entries stored before the field existed were never reclassified.
    classifiedByMember: reservation.classifiedByMember ?? false,
    echo,
    createdAt: reservation.createdAt.toISOString(),
    updatedAt: reservation.updatedAt.toISOString(),
  };
}
