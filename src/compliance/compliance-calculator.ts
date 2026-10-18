import {
  addDays,
  type BookingChannel,
  COMPLIANCE_APPROACHING_RATIO,
  type ComplianceLevel,
  type ComplianceStatus,
  type IsoDate,
  JURISDICTIONS,
  type JurisdictionRule,
  maxDate,
  minDate,
  nightsInYear,
  type PropertyComplianceSettings,
  type ReservationKind,
  type ReservationStatus,
  startOfYear,
} from '@stayledger/contracts';

/**
 * Pure night-cap arithmetic. Everything here is deterministic: the caller
 * supplies "today" in the property's time zone and the property's entries.
 */

/** Calendar entry as far as night counting is concerned. */
export interface CountedStay {
  kind: ReservationKind;
  status: ReservationStatus;
  channel: BookingChannel | null;
  checkIn: IsoDate;
  /** Exclusive. */
  checkOut: IsoDate;
}

export interface ComplianceInput {
  propertyId: string;
  propertyName: string;
  /** Stored settings, or `null` when the property has never been configured. */
  settings: PropertyComplianceSettings | null;
  /** The property's entries; anything that is not a confirmed reservation is ignored. */
  stays: readonly CountedStay[];
  year: number;
  /** Today in the property's time zone. */
  today: IsoDate;
  /** Whether the organization's plan includes limit enforcement in export feeds. */
  limitEnforcementEntitled: boolean;
}

export const DEFAULT_BUFFER_NIGHTS = 2;

export function defaultComplianceSettings(propertyId: string): PropertyComplianceSettings {
  return {
    propertyId,
    jurisdiction: null,
    capOverride: null,
    registrationNumber: null,
    priorNights: 0,
    priorNightsYear: null,
    enforceInExportFeeds: false,
    bufferNights: DEFAULT_BUFFER_NIGHTS,
  };
}

export function ruleFor(settings: PropertyComplianceSettings | null): JurisdictionRule | null {
  return settings?.jurisdiction ? JURISDICTIONS[settings.jurisdiction] : null;
}

/** The member's override wins over the jurisdiction default; `null` = no cap. */
export function effectiveCap(
  settings: PropertyComplianceSettings | null,
  rule: JurisdictionRule | null,
): number | null {
  if (!settings || !rule) return null;
  return settings.capOverride ?? rule.capNights;
}

/** Form registration numbers are compared in: upper case, without whitespace. */
export function normaliseRegistrationNumber(value: string): string {
  return value.toUpperCase().replace(/\s+/g, '');
}

export function yearOf(date: IsoDate): number {
  return Number(date.slice(0, 4));
}

/** Only confirmed guest stays count towards a night cap: no holds, cancellations or blocks. */
export function countsTowardsCap(stay: Pick<CountedStay, 'kind' | 'status'>): boolean {
  return stay.kind === 'reservation' && stay.status === 'confirmed';
}

export function complianceLevel(input: {
  tracked: boolean;
  cap: number | null;
  totalNights: number;
  bufferNights: number;
}): ComplianceLevel {
  const { tracked, cap, totalNights, bufferNights } = input;
  if (!tracked) return 'not_tracked';
  // Registration-only jurisdictions: nothing to count against.
  if (cap === null) return 'ok';
  if (totalNights > cap) return 'over_limit';
  if (cap - totalNights <= bufferNights) return 'at_limit';
  if (totalNights / cap >= COMPLIANCE_APPROACHING_RATIO) return 'approaching';
  return 'ok';
}

/**
 * The night on which the running total (prior nights first, then booked
 * nights in date order) reaches the cap. `null` when bookings do not reach it,
 * or when prior nights alone already did (that date is unknown to us).
 */
export function limitReachedOn(
  stays: readonly CountedStay[],
  year: number,
  priorNights: number,
  cap: number,
): IsoDate | null {
  const needed = cap - priorNights;
  if (needed <= 0) return null;
  const yearStart = startOfYear(year);
  const yearEnd = startOfYear(year + 1);
  const nights: IsoDate[] = [];
  for (const stay of stays) {
    const end = minDate(stay.checkOut, yearEnd);
    for (let night = maxDate(stay.checkIn, yearStart); night < end; night = addDays(night, 1)) {
      nights.push(night);
    }
  }
  if (nights.length < needed) return null;
  nights.sort();
  return nights[needed - 1] ?? null;
}

function registrationStatus(
  rule: JurisdictionRule | null,
  registrationNumber: string | null,
): ComplianceStatus['registration'] {
  const normalised = normaliseRegistrationNumber(registrationNumber ?? '');
  const pattern = rule?.registration.pattern ?? null;
  return {
    required: rule?.registration.required ?? false,
    provided: normalised !== '',
    // Invalid numbers are kept as entered and flagged; without a pattern we cannot judge.
    valid: normalised !== '' && pattern !== null ? new RegExp(pattern).test(normalised) : null,
  };
}

function nightsByChannel(
  stays: readonly CountedStay[],
  year: number,
): ComplianceStatus['byChannel'] {
  const totals = new Map<BookingChannel, number>();
  for (const stay of stays) {
    const nights = nightsInYear(stay.checkIn, stay.checkOut, year);
    // Guest reservations always carry a channel; anything without one was booked directly.
    const channel = stay.channel ?? 'direct';
    if (nights > 0) totals.set(channel, (totals.get(channel) ?? 0) + nights);
  }
  return [...totals]
    .map(([channel, nights]) => ({ channel, nights }))
    .sort((a, b) => b.nights - a.nights || a.channel.localeCompare(b.channel));
}

/**
 * Night-cap status of one property for one calendar year.
 *
 * Nights are summed per confirmed reservation across every channel and
 * source; overlapping reservations (an open double booking) each count until
 * one is cancelled, which errs on the side of warning early. Platforms echoing
 * our export feeds are not stays and are left out beforehand (`findEchoes`).
 */
export function computeComplianceStatus(input: ComplianceInput): ComplianceStatus {
  const { year, today } = input;
  const settings = input.settings ?? defaultComplianceSettings(input.propertyId);
  const rule = ruleFor(input.settings);
  const tracked = rule !== null;
  const cap = effectiveCap(input.settings, rule);
  const stays = input.stays.filter(countsTowardsCap);

  let bookedNights = 0;
  let stayedNights = 0;
  for (const stay of stays) {
    bookedNights += nightsInYear(stay.checkIn, stay.checkOut, year);
    if (stay.checkIn < today) {
      stayedNights += nightsInYear(stay.checkIn, minDate(stay.checkOut, today), year);
    }
  }
  const priorNights = settings.priorNightsYear === year ? settings.priorNights : 0;
  const totalNights = bookedNights + priorNights;
  const level = complianceLevel({
    tracked,
    cap,
    totalNights,
    bufferNights: settings.bufferNights,
  });

  return {
    propertyId: input.propertyId,
    propertyName: input.propertyName,
    year,
    settings,
    cap,
    bookedNights,
    stayedNights,
    priorNights,
    totalNights,
    remainingNights: cap === null ? null : Math.max(0, cap - totalNights),
    usedRatio: cap === null ? null : totalNights / cap,
    level,
    limitReachedOn:
      cap === null || totalNights < cap ? null : limitReachedOn(stays, year, priorNights, cap),
    // Enforcement only ever applies to the year in progress.
    enforcementActive:
      settings.enforceInExportFeeds &&
      input.limitEnforcementEntitled &&
      cap !== null &&
      year === yearOf(today) &&
      totalNights >= cap - settings.bufferNights,
    registration: registrationStatus(rule, settings.registrationNumber),
    byChannel: nightsByChannel(stays, year),
  };
}
