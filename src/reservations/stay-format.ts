import {
  BLOCK_REASON_LABELS,
  type BlockReason,
  type BookingChannel,
  channelName,
  type IsoDate,
  type ReservationKind,
} from '@stayledger/contracts';

/**
 * Wording for alerts and the activity trail. Dates are formatted without
 * Intl so the text never depends on the server's locale or time zone.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function dateParts(date: IsoDate): { year: string; month: string; day: number } {
  const [year = '', month = '', day = ''] = date.split('-');
  return { year, month: MONTHS[Number(month) - 1] ?? month, day: Number(day) };
}

/**
 * A stay or overlap from its first night to its (exclusive) end day, the way
 * hosts write stays: "12–14 Nov", "30 Nov – 2 Dec", "30 Dec 2026 – 2 Jan 2027".
 */
export function formatDateRange(start: IsoDate, end: IsoDate): string {
  const from = dateParts(start);
  const to = dateParts(end);
  if (from.year !== to.year) {
    return `${from.day} ${from.month} ${from.year} – ${to.day} ${to.month} ${to.year}`;
  }
  if (from.month !== to.month) return `${from.day} ${from.month} – ${to.day} ${to.month}`;
  return `${from.day}–${to.day} ${from.month}`;
}

/** Platform name, or "Manual" for entries without a channel. */
export function channelLabel(channel: BookingChannel | null): string {
  return channel ? channelName(channel) : 'Manual';
}

/** "Airbnb reservation", "Block (Owner stay)", "Booking.com block". */
export function entryLabel(entry: {
  kind: ReservationKind;
  channel: BookingChannel | null;
  blockReason: BlockReason | null;
}): string {
  if (entry.kind === 'reservation') return `${channelLabel(entry.channel)} reservation`;
  if (entry.channel) return `${channelName(entry.channel)} block`;
  const reason = entry.blockReason ?? 'other';
  return reason === 'other' ? 'Block' : `Block (${BLOCK_REASON_LABELS[reason]})`;
}

/**
 * Activity text for a member reclassifying an imported entry, named as it was
 * before: "Booking.com reservation at Canal Loft (12–14 Nov) marked as a
 * closure, not a stay".
 */
export function reclassificationSummary(
  before: Parameters<typeof entryLabel>[0] & { checkIn: IsoDate; checkOut: IsoDate },
  kind: ReservationKind,
  propertyName: string,
): string {
  const outcome = kind === 'block' ? 'marked as a closure, not a stay' : 'marked as a booking';
  const dates = formatDateRange(before.checkIn, before.checkOut);
  return `${entryLabel(before)} at ${propertyName} (${dates}) ${outcome}`;
}

export function pluralizeNights(nights: number): string {
  return `${nights} ${nights === 1 ? 'night' : 'nights'}`;
}
