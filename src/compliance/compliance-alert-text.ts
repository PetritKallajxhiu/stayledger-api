import type { ComplianceStatus, JurisdictionRule } from '@stayledger/contracts';

/**
 * Wording for compliance alerts. Counts are specific; legal conclusions are
 * not: we report what the tracked calendars add up to and point the host to
 * their local authority, never claiming a stay is or is not lawful.
 */

export interface AlertText {
  title: string;
  message: string;
}

const CAVEAT =
  'This count only includes stays in your connected calendars and manual entries. ' +
  'Confirm the rules that apply to your home with your local authority.';

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** "London (Greater London)" → "London". */
export function placeName(rule: JurisdictionRule): string {
  return rule.name.split(' (')[0] ?? rule.name;
}

/** "London 90-night limit", "your 60-night limit", "London limit, set to 60 nights". */
export function limitLabel(rule: JurisdictionRule, cap: number): string {
  if (rule.code === 'custom') return `your ${cap}-night limit`;
  return cap === rule.capNights
    ? `${placeName(rule)} ${cap}-night limit`
    : `${placeName(rule)} limit, set to ${plural(cap, 'night')}`;
}

function counted(status: ComplianceStatus, rule: JurisdictionRule, cap: number): string {
  return (
    `${status.propertyName} has ${status.totalNights} of ${plural(cap, 'night')} booked ` +
    `in ${status.year} (${limitLabel(rule, cap)})`
  );
}

function enforcementNote(status: ComplianceStatus): string {
  return status.enforcementActive
    ? 'Your export feeds now show the rest of the year as unavailable, so platforms that import them close the calendar at their next refresh.'
    : 'Consider closing the calendar on every platform, or turn on limit enforcement in export feeds.';
}

export function capApproachingText(
  status: ComplianceStatus,
  rule: JurisdictionRule,
  cap: number,
): AlertText {
  return {
    title: `${status.propertyName} is approaching its ${status.year} night limit`,
    message:
      `${counted(status, rule, cap)}, counting every channel. ` +
      `${plural(status.remainingNights ?? 0, 'night')} remain before the limit. ${CAVEAT}`,
  };
}

export function capReachedText(
  status: ComplianceStatus,
  rule: JurisdictionRule,
  cap: number,
): AlertText {
  const over = status.totalNights - cap;
  const remaining = status.remainingNights ?? 0;
  const title =
    over > 0
      ? `${status.propertyName} is over its ${status.year} night limit`
      : remaining === 0
        ? `${status.propertyName} has reached its ${status.year} night limit`
        : `${status.propertyName} is ${plural(remaining, 'night')} from its ${status.year} night limit`;
  const position = over > 0 ? `, ${plural(over, 'night')} more than the limit` : '';
  return {
    title,
    message: `${counted(status, rule, cap)}${position}. ${enforcementNote(status)} ${CAVEAT}`,
  };
}

export function registrationMissingText(propertyName: string, rule: JurisdictionRule): AlertText {
  const label = rule.registration.label;
  const named =
    label === 'Registration number' ? 'a registration number' : `a registration number (${label})`;
  return {
    title: `Registration number missing for ${propertyName}`,
    message:
      `${placeName(rule)} usually requires ${named} for short-term rentals. ` +
      `Add it to ${propertyName}’s compliance settings to keep it on record. ` +
      'Confirm the requirement with your local authority.',
  };
}
