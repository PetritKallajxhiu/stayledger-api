import type { Id, IsoDate, IsoDateTime, PageQuery } from './common.js';
import type { BookingChannel } from './channels.js';

export const RESERVATION_KINDS = ['reservation', 'block'] as const;
/** `block` = nights unavailable without a guest stay we know of (owner stay, maintenance, platform block). */
export type ReservationKind = (typeof RESERVATION_KINDS)[number];

export const RESERVATION_STATUSES = ['confirmed', 'tentative', 'cancelled'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export const RESERVATION_SOURCES = ['ical', 'manual', 'demo'] as const;
/**
 * - `ical`: imported from a platform calendar feed; dates and status are read-only.
 * - `manual`: entered by a member; fully editable.
 * - `demo`: generated demo data.
 */
export type ReservationSource = (typeof RESERVATION_SOURCES)[number];

export const BLOCK_REASONS = ['owner_stay', 'maintenance', 'platform_block', 'other'] as const;
export type BlockReason = (typeof BLOCK_REASONS)[number];

export const BLOCK_REASON_LABELS: Readonly<Record<BlockReason, string>> = {
  owner_stay: 'Owner stay',
  maintenance: 'Maintenance',
  platform_block: 'Blocked on platform',
  other: 'Other',
};

export const CANCELLATION_REASONS = ['removed_from_feed', 'cancelled_in_feed', 'manual'] as const;
export type CancellationReason = (typeof CANCELLATION_REASONS)[number];

export const GUEST_NAME_MAX_LENGTH = 120;
export const NOTES_MAX_LENGTH = 2000;
/** Longest stay we accept, in nights. */
export const MAX_STAY_NIGHTS = 365;

export interface Reservation {
  id: Id;
  propertyId: Id;
  kind: ReservationKind;
  status: ReservationStatus;
  source: ReservationSource;
  /** Platform or `direct`. `null` for manual blocks. */
  channel: BookingChannel | null;
  checkIn: IsoDate;
  /** Exclusive: the departure day. */
  checkOut: IsoDate;
  nights: number;
  guestName: string | null;
  guestCount: number | null;
  /** Platform confirmation code when known (e.g. parsed from Airbnb’s reservation link). */
  externalRef: string | null;
  /** Event title as published by the platform, for imported entries. */
  feedSummary: string | null;
  notes: string | null;
  blockReason: BlockReason | null;
  /** Calendar connection that imported this entry. */
  connectionId: Id | null;
  cancelledAt: IsoDateTime | null;
  cancellationReason: CancellationReason | null;
  /** First and last time the entry was present in its feed (imported entries only). */
  firstSeenAt: IsoDateTime | null;
  lastSeenAt: IsoDateTime | null;
  openConflictIds: Id[];
  /** True when a member reclassified this imported entry (kind); syncs keep the member's choice. */
  classifiedByMember: boolean;
  /**
   * True when this imported entry is a platform's copy of dates we published to
   * it in an export feed (an echo), not a separate stay. Echoes are left out of
   * conflicts, night counts and guest figures; lists and the calendar show them
   * as copies.
   */
  echo: boolean;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export interface CreateReservationRequest {
  propertyId: Id;
  kind: ReservationKind;
  /** Required for reservations (`direct` or a platform); ignored for blocks. */
  channel?: BookingChannel;
  checkIn: IsoDate;
  checkOut: IsoDate;
  status?: Exclude<ReservationStatus, 'cancelled'>;
  guestName?: string | null;
  guestCount?: number | null;
  externalRef?: string | null;
  notes?: string | null;
  blockReason?: BlockReason | null;
}

/**
 * Manual entries accept every field. Imported entries only accept the
 * enrichment fields `guestName`, `guestCount` and `notes`, plus `kind`, which
 * lets a member reclassify an event from a date-only platform (e.g. mark a
 * Booking.com closure as a block so it does not count as a let night). The
 * choice is kept across future syncs.
 */
export type UpdateReservationRequest = Partial<Omit<CreateReservationRequest, 'propertyId'>>;

/** Platforms whose calendar feeds cannot tell bookings from closures. */
export const DATE_ONLY_CHANNELS = [
  'booking_com',
  'agoda',
  'expedia',
  'holidu',
  'hipcamp',
  'plum_guide',
  'glamping_hub',
  'other',
] as const;

export const RESERVATION_SORTS = ['checkIn', '-checkIn', 'createdAt', '-createdAt'] as const;
export type ReservationSort = (typeof RESERVATION_SORTS)[number];

export interface ReservationListQuery extends PageQuery {
  propertyId?: Id;
  status?: ReservationStatus;
  kind?: ReservationKind;
  source?: ReservationSource;
  channel?: BookingChannel;
  /** Stays that overlap [from, to). */
  from?: IsoDate;
  to?: IsoDate;
  /** Matches guest name, external reference and notes. */
  search?: string;
  sort?: ReservationSort;
}

/* -------------------------------------------------------------------------- */
/*  Calendar                                                                  */
/* -------------------------------------------------------------------------- */

export const CALENDAR_MAX_DAYS = 120;

export interface CalendarQuery {
  from: IsoDate;
  /** Exclusive. At most {@link CALENDAR_MAX_DAYS} after `from`. */
  to: IsoDate;
  propertyIds?: Id[];
}

export interface CalendarProperty {
  id: Id;
  name: string;
  nickname: string | null;
  color: string;
  timezone: string;
}

export interface CalendarResponse {
  from: IsoDate;
  to: IsoDate;
  properties: CalendarProperty[];
  /** Non-cancelled entries overlapping the range. */
  entries: Reservation[];
  conflicts: Conflict[];
}

/* -------------------------------------------------------------------------- */
/*  Conflicts                                                                 */
/* -------------------------------------------------------------------------- */

export const CONFLICT_TYPES = ['double_booking', 'reservation_overlaps_block'] as const;
/**
 * - `double_booking`: two guest reservations overlap (critical).
 * - `reservation_overlaps_block`: a guest reservation overlaps a manual or platform block (warning).
 *
 * A platform block whose dates exactly match a reservation from another channel
 * is treated as that platform mirroring our export feed and is not a conflict.
 */
export type ConflictType = (typeof CONFLICT_TYPES)[number];

export const CONFLICT_STATUSES = ['open', 'resolved', 'dismissed'] as const;
export type ConflictStatus = (typeof CONFLICT_STATUSES)[number];

export interface Conflict {
  id: Id;
  propertyId: Id;
  type: ConflictType;
  severity: 'critical' | 'warning';
  status: ConflictStatus;
  reservationIds: [Id, Id];
  channels: [BookingChannel | null, BookingChannel | null];
  overlapStart: IsoDate;
  overlapEnd: IsoDate;
  nights: number;
  detectedAt: IsoDateTime;
  resolvedAt: IsoDateTime | null;
}

export interface ConflictListQuery extends PageQuery {
  status?: ConflictStatus;
  propertyId?: Id;
}
