import {
  addDays,
  type DashboardSummary,
  type IsoDate,
  maxDate,
  minDate,
  type ReservationKind,
} from '@stayledger/contracts';

export const OCCUPANCY_WINDOW_DAYS = 30;

/** A non-cancelled calendar entry. */
export interface OccupancyEntry {
  propertyId: string;
  kind: ReservationKind;
  checkIn: IsoDate;
  /** Exclusive. */
  checkOut: IsoDate;
}

function nightsWithin(entry: OccupancyEntry, from: IsoDate, to: IsoDate): IsoDate[] {
  const nights: IsoDate[] = [];
  const end = minDate(entry.checkOut, to);
  for (let night = maxDate(entry.checkIn, from); night < end; night = addDays(night, 1)) {
    nights.push(night);
  }
  return nights;
}

/**
 * Booked share of the nights in [from, from + days) across active properties.
 * Each property-night counts once however many entries cover it; nights that
 * are only blocked leave both the numerator and the denominator.
 */
export function occupancy(
  entries: readonly OccupancyEntry[],
  activePropertyIds: readonly string[],
  from: IsoDate,
  days: number = OCCUPANCY_WINDOW_DAYS,
): DashboardSummary['occupancyNext30'] {
  const to = addDays(from, days);
  const active = new Set(activePropertyIds);
  const booked = new Map<string, Set<IsoDate>>();
  const blocked = new Map<string, Set<IsoDate>>();
  for (const entry of entries) {
    if (!active.has(entry.propertyId)) continue;
    const target = entry.kind === 'reservation' ? booked : blocked;
    const nights = target.get(entry.propertyId) ?? new Set<IsoDate>();
    for (const night of nightsWithin(entry, from, to)) nights.add(night);
    target.set(entry.propertyId, nights);
  }

  let bookedNights = 0;
  let blockedOnly = 0;
  for (const id of active) {
    const bookedHere = booked.get(id) ?? new Set<IsoDate>();
    bookedNights += bookedHere.size;
    for (const night of blocked.get(id) ?? []) if (!bookedHere.has(night)) blockedOnly += 1;
  }
  const availableNights = days * active.size - blockedOnly;
  return {
    bookedNights,
    availableNights,
    ratio: availableNights > 0 ? bookedNights / availableNights : null,
  };
}
