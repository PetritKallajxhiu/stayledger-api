import {
  type BookingChannel,
  channelName,
  DATE_ONLY_CHANNELS,
  type FieldError,
  nightsBetween,
  type UpdateReservationRequest,
} from '@stayledger/contracts';
import type { Reservation } from './reservation.schema.js';
import { stayDateErrors } from './stay-dates.js';

/** Fields members may change on imported entries: enrichment the platform feed does not carry. */
export const ENRICHMENT_FIELDS: readonly (keyof UpdateReservationRequest)[] = [
  'guestName',
  'guestCount',
  'notes',
];

const CHANNEL_REQUIRED = 'Choose where the booking came from (direct or a platform).';

/** Platforms whose feeds cannot tell bookings from closures, so members may reclassify their entries. */
const RECLASSIFIABLE: ReadonlySet<BookingChannel> = new Set(DATE_ONLY_CHANNELS);

type Entry = Pick<
  Reservation,
  | 'kind'
  | 'status'
  | 'source'
  | 'channel'
  | 'checkIn'
  | 'checkOut'
  | 'nights'
  | 'guestName'
  | 'guestCount'
  | 'externalRef'
  | 'notes'
  | 'blockReason'
> &
  Partial<Pick<Reservation, 'classifiedByMember'>>;

export type ReservationChanges = Partial<Omit<Entry, 'source'>>;

export type UpdatePlan =
  | { ok: true; changes: ReservationChanges; affectsAvailability: boolean }
  | { ok: false; detail: string; errors: FieldError[] };

/** Imported and demo entries mirror a platform calendar; manual ones are ours. */
export function isImported(entry: Pick<Reservation, 'source'>): boolean {
  return entry.source !== 'manual';
}

/** Where an imported entry came from, for messages. */
export function importedFrom(entry: Pick<Reservation, 'channel'>): string {
  return entry.channel ? channelName(entry.channel) : 'a calendar feed';
}

/**
 * Whether members may change the kind of an imported entry: only for
 * date-only platforms, whose feeds publish bookings and closures alike.
 */
export function isReclassifiable(entry: Pick<Reservation, 'channel'>): boolean {
  return entry.channel !== null && RECLASSIFIABLE.has(entry.channel);
}

function requestedFields(request: UpdateReservationRequest): (keyof UpdateReservationRequest)[] {
  return (Object.keys(request) as (keyof UpdateReservationRequest)[]).filter(
    (field) => request[field] !== undefined,
  );
}

function differing(current: Entry, candidate: ReservationChanges): ReservationChanges {
  return Object.fromEntries(
    Object.entries(candidate).filter(
      ([field, value]) => value !== current[field as keyof ReservationChanges],
    ),
  );
}

/** Field errors for an imported entry: everything the platform owns is rejected. */
function importedFieldErrors(current: Entry, request: UpdateReservationRequest): FieldError[] {
  return requestedFields(request).flatMap((field): FieldError[] => {
    if (ENRICHMENT_FIELDS.includes(field)) return [];
    if (field === 'kind') {
      return isReclassifiable(current)
        ? []
        : [
            {
              field,
              message: `${importedFrom(current)} marks bookings and blocks itself, so this cannot be changed.`,
            },
          ];
    }
    return [
      { field, message: `Imported from ${importedFrom(current)}; change it on the platform.` },
    ];
  });
}

/**
 * The kind change a PATCH asks for, with the fields that follow it:
 * - imported entries (date-only platforms): the block reason follows the kind
 *   and the entry is marked as classified by a member, so syncs keep it;
 * - manual blocks have no channel and default to the `other` reason;
 * - manual reservations need a channel, from the request or the entry.
 */
function kindChange(
  current: Entry,
  request: UpdateReservationRequest,
): { ok: true; changes: ReservationChanges } | { ok: false; errors: FieldError[] } {
  const kind = request.kind;
  if (kind === undefined || kind === current.kind) return { ok: true, changes: {} };
  if (isImported(current)) {
    return {
      ok: true,
      changes: {
        kind,
        blockReason: kind === 'block' ? 'platform_block' : null,
        classifiedByMember: true,
      },
    };
  }
  if (kind === 'block') {
    return {
      ok: true,
      changes: { kind, channel: null, blockReason: request.blockReason ?? 'other' },
    };
  }
  const channel = request.channel ?? current.channel;
  if (!channel) return { ok: false, errors: [{ field: 'channel', message: CHANNEL_REQUIRED }] };
  return { ok: true, changes: { kind, channel, blockReason: null } };
}

/**
 * Decides what a PATCH changes:
 * - imported entries only accept the enrichment fields, plus `kind` on
 *   date-only platforms; anything else is rejected per field, because the
 *   platform owns it;
 * - cancelled entries cannot be reopened through `status`;
 * - dates are re-validated together and `nights` follows them;
 * - `channel` applies to reservations and `blockReason` to blocks only,
 *   judged by the kind the entry has after the change.
 */
export function planReservationUpdate(
  current: Entry,
  request: UpdateReservationRequest,
): UpdatePlan {
  if (isImported(current)) {
    const errors = importedFieldErrors(current, request);
    if (errors.length) {
      const onlyKind = errors.every((error) => error.field === 'kind');
      return {
        ok: false,
        detail: onlyKind
          ? 'The type of this imported entry cannot be changed.'
          : 'Imported entries only accept guest details and notes.',
        errors,
      };
    }
  }
  if (request.status !== undefined && current.status === 'cancelled') {
    return {
      ok: false,
      detail: 'Cancelled entries cannot be reopened.',
      errors: [
        {
          field: 'status',
          message: 'This entry is cancelled and cannot be reopened. Create a new entry instead.',
        },
      ],
    };
  }

  const reclassified = kindChange(current, request);
  if (!reclassified.ok) {
    return { ok: false, detail: 'A reservation needs a channel.', errors: reclassified.errors };
  }
  const candidate: ReservationChanges = { ...reclassified.changes };
  const kind = request.kind ?? current.kind;
  if (request.checkIn !== undefined || request.checkOut !== undefined) {
    const checkIn = request.checkIn ?? current.checkIn;
    const checkOut = request.checkOut ?? current.checkOut;
    const errors = stayDateErrors(checkIn, checkOut);
    if (errors.length) return { ok: false, detail: 'The dates are invalid.', errors };
    candidate.checkIn = checkIn;
    candidate.checkOut = checkOut;
    candidate.nights = nightsBetween(checkIn, checkOut);
  }
  if (request.status !== undefined) candidate.status = request.status;
  if (request.channel !== undefined && kind === 'reservation') {
    candidate.channel = request.channel;
  }
  if (request.blockReason !== undefined && kind === 'block') {
    candidate.blockReason = request.blockReason ?? 'other';
  }
  if (request.guestName !== undefined) candidate.guestName = request.guestName;
  if (request.guestCount !== undefined) candidate.guestCount = request.guestCount;
  if (request.externalRef !== undefined) candidate.externalRef = request.externalRef;
  if (request.notes !== undefined) candidate.notes = request.notes;

  const changes = differing(current, candidate);
  const affectsAvailability = (['kind', 'checkIn', 'checkOut', 'status', 'channel'] as const).some(
    (field) => field in changes,
  );
  return { ok: true, changes, affectsAvailability };
}
