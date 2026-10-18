import type { BookingChannel, ConflictType, IsoDate, ReservationKind } from '@stayledger/contracts';
import { channelLabel, formatDateRange, pluralizeNights } from '../stay-format.js';

/** One side of a conflict, as needed for wording. */
export interface ConflictParty {
  kind: ReservationKind;
  channel: BookingChannel | null;
}

interface ConflictDates {
  type: ConflictType;
  overlapStart: IsoDate;
  overlapEnd: IsoDate;
}

/** Stable alert key of a conflict, so the alert follows the conflict's lifecycle. */
export function conflictAlertKey(conflictId: string): string {
  return `conflict:${conflictId}`;
}

export function conflictTitle(type: ConflictType, propertyName: string): string {
  return type === 'double_booking'
    ? `Double booking at ${propertyName}`
    : `Booking overlaps a block at ${propertyName}`;
}

/** Alert body naming the platforms involved, the dates and what to do. */
export function conflictMessage(
  conflict: ConflictDates & { nights: number },
  parties: readonly [ConflictParty, ConflictParty],
): string {
  const when = `on ${formatDateRange(conflict.overlapStart, conflict.overlapEnd)} (${pluralizeNights(conflict.nights)})`;
  if (conflict.type === 'double_booking') {
    const [first, second] = parties.map((party) => channelLabel(party.channel));
    const who =
      first === second ? `Two ${first} reservations` : `${first} and ${second} reservations`;
    return `${who} overlap ${when}. Move or cancel one of the stays on its platform, then check that every calendar is blocked.`;
  }
  const reservation = parties.find((party) => party.kind === 'reservation') ?? parties[0];
  const block = parties.find((party) => party !== reservation) ?? parties[1];
  const blockSource = block.channel
    ? `a block from ${channelLabel(block.channel)}`
    : 'a manual block';
  return `${channelLabel(reservation.channel)} reservation overlaps ${blockSource} ${when}. Check whether those nights are really unavailable before the guest arrives.`;
}

function conflictLabel(type: ConflictType): string {
  return type === 'double_booking' ? 'Double booking' : 'Booking overlapping a block';
}

/** Activity-trail summary for a conflict changing state. */
export function conflictActivitySummary(
  event: 'detected' | 'resolved' | 'dismissed',
  conflict: ConflictDates,
  propertyName: string,
): string {
  const label = conflictLabel(conflict.type);
  const dates = formatDateRange(conflict.overlapStart, conflict.overlapEnd);
  return event === 'detected'
    ? `${label} detected at ${propertyName} (${dates})`
    : `${label} at ${propertyName} ${event} (${dates})`;
}
