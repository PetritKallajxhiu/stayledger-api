import type {
  BlockReason,
  ChannelKey,
  IsoDate,
  ReservationKind,
  ReservationStatus,
} from '@stayledger/contracts';
import type { ParsedEvent } from './ics-parser.js';

/** UID domain of the events we publish; seeing it in an imported feed means our export echoed back. */
export const OWN_UID_SUFFIX = '@stayledger.app';
export const FEED_SUMMARY_MAX_LENGTH = 200;
const EXTERNAL_REF_MAX_LENGTH = 80;

/**
 * An imported event as we store it. Deliberately minimal: descriptions and
 * the guest phone digits Airbnb includes are never kept, only the summary
 * text and the platform's confirmation code.
 */
export interface ClassifiedEvent {
  uid: string;
  checkIn: IsoDate;
  checkOut: IsoDate;
  kind: ReservationKind;
  status: ReservationStatus;
  blockReason: BlockReason | null;
  externalRef: string | null;
  feedSummary: string | null;
}

/** Platforms whose feeds only carry unavailable date ranges, so bookings and closures look alike. */
const DATE_ONLY_CHANNELS: ReadonlySet<ChannelKey> = new Set([
  'booking_com',
  'agoda',
  'expedia',
  'holidu',
  'hipcamp',
  'plum_guide',
  'glamping_hub',
]);

const BLOCK_TEXT = /not available|unavailable|blocked|closed/i;
const AIRBNB_CODE = [
  /\/reservations\/details\/([A-Z0-9]{6,20})\b/i,
  /[?&]code=([A-Z0-9]{6,20})\b/i,
];

/** Airbnb's confirmation code (e.g. HMABC123XY) from the reservation link in the description. */
export function airbnbReservationCode(description: string | null): string | null {
  if (!description) return null;
  for (const pattern of AIRBNB_CODE) {
    const code = pattern.exec(description)?.[1];
    if (code) return code.toUpperCase().slice(0, EXTERNAL_REF_MAX_LENGTH);
  }
  return null;
}

interface Classification {
  kind: ReservationKind;
  tentative?: boolean;
  externalRef?: string | null;
}

function classifyByChannel(event: ParsedEvent, channel: ChannelKey): Classification {
  const summary = event.summary ?? '';
  if (channel === 'airbnb') {
    // Bookings are "Reserved"; every other title ("Airbnb (Not available)", "Not available") is a block.
    return /^reserved\b/i.test(summary)
      ? { kind: 'reservation', externalRef: airbnbReservationCode(event.description) }
      : { kind: 'block' };
  }
  if (channel === 'vrbo') {
    if (/^tentative\b/i.test(summary)) return { kind: 'reservation', tentative: true };
    return BLOCK_TEXT.test(summary) ? { kind: 'block' } : { kind: 'reservation' };
  }
  if (DATE_ONLY_CHANNELS.has(channel)) {
    // Treated as bookings; conflict detection recognises dates that mirror our own export.
    return { kind: 'reservation' };
  }
  return BLOCK_TEXT.test(summary) ? { kind: 'block' } : { kind: 'reservation' };
}

function statusOf(event: ParsedEvent, tentative: boolean): ReservationStatus {
  if (event.status === 'cancelled') return 'cancelled';
  return tentative || event.status === 'tentative' ? 'tentative' : 'confirmed';
}

/**
 * Decides what an imported event means for the platform it came from.
 * Returns `null` for events to ignore (our own export echoed back).
 */
export function classifyEvent(event: ParsedEvent, channel: ChannelKey): ClassifiedEvent | null {
  if (event.uid.toLowerCase().endsWith(OWN_UID_SUFFIX)) return null;
  const { kind, tentative = false, externalRef = null } = classifyByChannel(event, channel);
  return {
    uid: event.uid,
    checkIn: event.checkIn,
    checkOut: event.checkOut,
    kind,
    status: statusOf(event, tentative),
    blockReason: kind === 'block' ? 'platform_block' : null,
    externalRef,
    feedSummary: event.summary?.slice(0, FEED_SUMMARY_MAX_LENGTH) ?? null,
  };
}
