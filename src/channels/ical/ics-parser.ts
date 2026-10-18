import { addDays, isIsoDate, type IsoDate, isValidTimeZone, todayIn } from '@stayledger/contracts';
import ICAL from 'ical.js';
import { createHash } from 'node:crypto';
import { FeedFetchError } from '../fetching/feed-fetch-error.js';
import { type WallClock, wallClockAsUtc, zonedTimeToInstant } from './zoned-time.js';

/** Events read from one feed; the rest are counted as ignored and removals are not applied. */
export const MAX_FEED_EVENTS = 5000;
const MAX_UID_LENGTH = 512;
const DAY_SECONDS = 86_400;
const RECURRENCE_PROPERTIES = ['rrule', 'rdate', 'recurrence-id'];

/**
 * Time zones defined in the feed itself are untrusted rules that ical.js
 * expands one transition at a time, up to the year it is asked about plus a
 * margin. They are only consulted for times up to this year; later times are
 * read like an unknown TZID.
 */
export const MAX_FEED_ZONE_YEAR = 2100;
/**
 * Work all of a feed's own time zones may do together, counted in
 * transitions: each observance and RDATE counts as one, and so does each year
 * a recurrence rule is stepped through, with or without a transition.
 */
export const MAX_FEED_ZONE_TRANSITIONS = 10_000;
/**
 * Rule parts real time zones use, with the most values each one lists:
 * `BYMONTH=3;BYDAY=-1SU`, `BYMONTH=4;BYMONTHDAY=1`, or a weekday within a
 * week of days (`BYMONTH=4;BYMONTHDAY=1,2,3,4,5,6,7;BYDAY=SU`). ical.js leaves
 * other yearly forms (BYWEEKNO on its own, say) unexpanded, and longer lists
 * or parts that repeat within a day multiply the work for every year.
 */
const ZONE_RULE_PARTS: Readonly<Record<string, number>> = { BYMONTH: 1, BYDAY: 1, BYMONTHDAY: 7 };

export type FeedEventStatus = 'confirmed' | 'tentative' | 'cancelled';

/** A VEVENT reduced to property-local nights. `checkOut` is exclusive. */
export interface ParsedEvent {
  uid: string;
  checkIn: IsoDate;
  checkOut: IsoDate;
  summary: string | null;
  description: string | null;
  status: FeedEventStatus;
}

export interface ParsedCalendar {
  /** VEVENT components in the feed, including ignored ones. */
  total: number;
  events: ParsedEvent[];
  /** Recurring, zero-length, malformed or duplicate events, and events beyond the cap. */
  ignored: number;
  /** The feed had more than {@link MAX_FEED_EVENTS} events. */
  truncated: boolean;
}

type IcalComponent = InstanceType<typeof ICAL.Component>;
type IcalProperty = InstanceType<typeof ICAL.Property>;
type IcalRecur = InstanceType<typeof ICAL.Recur>;
type IcalTime = InstanceType<typeof ICAL.Time>;
type IcalTimezone = InstanceType<typeof ICAL.Timezone>;

interface ParseContext {
  /** Property time zone: DATE-TIME values are converted to it; floating times are read in it. */
  timezone: string;
  /** VTIMEZONE definitions from the feed, for TZIDs that are not IANA names. */
  zoneDefinitions: Map<string, IcalComponent>;
  /** Zones built from those definitions on first use; `null` when one was refused. */
  zones: Map<string, IcalTimezone | null>;
  /** What is left of {@link MAX_FEED_ZONE_TRANSITIONS} for the feed's zones. */
  zoneBudget: number;
}

function isFoldWhitespace(byte: number | undefined): boolean {
  return byte === 0x20 || byte === 0x09;
}

/**
 * Removes RFC 5545 line folds (CRLF or LF followed by a space or tab) at the
 * byte level, before UTF-8 decoding, so a fold that splits a multi-byte
 * character is repaired instead of producing replacement characters.
 */
export function unfoldLines(body: Buffer): Buffer {
  const out = Buffer.allocUnsafe(body.length);
  let length = 0;
  for (let index = 0; index < body.length; index += 1) {
    const byte = body[index];
    if (byte === 0x0d && body[index + 1] === 0x0a && isFoldWhitespace(body[index + 2])) {
      index += 2;
      continue;
    }
    if (byte === 0x0a && isFoldWhitespace(body[index + 1])) {
      index += 1;
      continue;
    }
    out[length] = byte ?? 0;
    length += 1;
  }
  return out.subarray(0, length);
}

function invalidCalendar(cause?: unknown): FeedFetchError {
  return new FeedFetchError('invalid_calendar', null, { cause });
}

/** Content lines of a calendar body, or an error when it is not a complete VCALENDAR. */
function contentLines(body: Buffer): string[] {
  const text = new TextDecoder('utf-8').decode(unfoldLines(body));
  const lines = text.split(/\r\n|\n|\r/).filter((line) => line.trim() !== '');
  if (!/^BEGIN:VCALENDAR$/i.test(lines[0]?.trim() ?? '')) throw invalidCalendar();
  // A body cut off mid-transfer would silently lose events, which would look like cancellations.
  if (!/^END:VCALENDAR$/i.test(lines.at(-1)?.trim() ?? '')) throw invalidCalendar();
  // A line without a colon cannot be a content line; drop it rather than reject the whole feed.
  return lines.filter((line) => line.includes(':'));
}

function readCalendar(body: Buffer): IcalComponent {
  const text = contentLines(body).join('\r\n');
  let parsed: unknown;
  try {
    parsed = ICAL.parse(text);
  } catch (error) {
    throw invalidCalendar(error);
  }
  if (!Array.isArray(parsed)) throw invalidCalendar();
  const root: unknown[] = Array.isArray(parsed[0]) ? (parsed[0] as unknown[]) : parsed;
  const calendar = new ICAL.Component(root);
  if (calendar.name !== 'vcalendar') throw invalidCalendar();
  return calendar;
}

function zoneDefinitions(calendar: IcalComponent): Map<string, IcalComponent> {
  const definitions = new Map<string, IcalComponent>();
  for (const component of calendar.getAllSubcomponents('vtimezone')) {
    const tzid = component.getFirstPropertyValue('tzid');
    if (typeof tzid === 'string' && tzid) definitions.set(tzid, component);
  }
  return definitions;
}

function timeValue(property: IcalProperty | null): IcalTime | null {
  const value = property?.getFirstValue();
  return value instanceof ICAL.Time ? value : null;
}

function wallClock(time: IcalTime): WallClock {
  return {
    year: time.year,
    month: time.month,
    day: time.day,
    hour: time.hour,
    minute: time.minute,
    second: time.second,
  };
}

function dateOf(time: IcalTime): IsoDate {
  const pad = (value: number, size: number) => String(value).padStart(size, '0');
  return `${pad(time.year, 4)}-${pad(time.month, 2)}-${pad(time.day, 2)}`;
}

/** A yearly rule of the kind real time zones use, in a form ical.js expands year by year. */
function isZoneRule(rule: IcalRecur): boolean {
  return (
    rule.freq === 'YEARLY' &&
    Object.entries(rule.parts).every(
      ([part, values]) => Array.isArray(values) && values.length <= (ZONE_RULE_PARTS[part] ?? 0),
    )
  );
}

/**
 * `rule` ending no later than `lastYear`. Without an UNTIL, ical.js searches
 * up to the year 20000 for a first occurrence of a rule that matches no day.
 */
function endingBy(rule: IcalRecur, lastYear: number): IcalRecur {
  if (rule.until && rule.until.year <= lastYear) return rule;
  const bounded = rule.clone();
  bounded.until = ICAL.Time.fromData({
    year: lastYear,
    month: 12,
    day: 31,
    hour: 23,
    minute: 59,
    second: 59,
  });
  return bounded;
}

/**
 * Whether a VTIMEZONE stays within the feed's transition budget when expanded
 * as far as ical.js covers. Only yearly rules of the kind real zones use are
 * accepted (a FREQ=MINUTELY rule, say, would expand to millions of
 * transitions), each cut off after the last year zones are used for. ical.js
 * steps through every year from DTSTART to that end, with or without a
 * transition, so the years are charged up front; the rule is then run with
 * the recurrence iterator ical.js itself uses, and refused if it changes more
 * than once in a year. Everything is charged even when the zone is refused,
 * so the work for all of a feed's zones together stays bounded before
 * ical.js expands anything.
 */
function fitsZoneBudget(definition: IcalComponent, context: ParseContext): boolean {
  const lastYear = MAX_FEED_ZONE_YEAR + ICAL.Timezone.EXTRA_COVERAGE;
  for (const observance of definition.getAllSubcomponents()) {
    context.zoneBudget -= 1 + observance.getAllProperties('rdate').length;
    if (context.zoneBudget < 0) return false;
    const ruleProperty = observance.getFirstProperty('rrule');
    if (!ruleProperty) continue;
    const rule: unknown = ruleProperty.getFirstValue();
    const start: unknown = observance.getFirstPropertyValue('dtstart');
    if (!(rule instanceof ICAL.Recur) || !(start instanceof ICAL.Time) || !isZoneRule(rule)) {
      return false;
    }
    const bounded = endingBy(rule, lastYear);
    const years = Math.max(0, (bounded.until?.year ?? lastYear) - start.year + 1);
    context.zoneBudget -= years;
    if (context.zoneBudget < 0) return false;
    // ICAL.Timezone expands the zone from this property: it must see the bounded rule too.
    ruleProperty.setValue(bounded);
    // Real zones change at most once a year per observance: the years charged cover the changes.
    const iterator = bounded.iterator(start);
    let previousYear: number | null = null;
    for (let next = iterator.next(); next; next = iterator.next()) {
      if (next.year === previousYear) return false;
      previousYear = next.year;
    }
  }
  return true;
}

/**
 * The feed-defined zone for `tzid`, built on first use. Refused or empty
 * definitions are `null`, and the time is then read like one with an unknown TZID.
 */
function feedZone(tzid: string, context: ParseContext): IcalTimezone | null {
  const known = context.zones.get(tzid);
  if (known !== undefined) return known;
  let zone: IcalTimezone | null = null;
  const definition = context.zoneDefinitions.get(tzid);
  try {
    if (definition && fitsZoneBudget(definition, context)) {
      zone = new ICAL.Timezone(definition);
      // Expand once, as far as zones are used, so no later lookup expands again.
      zone.utcOffset(ICAL.Time.fromData({ year: MAX_FEED_ZONE_YEAR, month: 1, day: 1 }));
      if (!zone.changes.length) zone = null;
    }
  } catch {
    // ical.js throws on rules it cannot iterate (e.g. BYMONTHDAY=30 in February only).
    zone = null;
  }
  context.zones.set(tzid, zone);
  return zone;
}

/** Instant of a DATE-TIME: UTC, a TZID (IANA or defined in the feed), or floating in the property zone. */
function instantOf(time: IcalTime, property: IcalProperty, context: ParseContext): number {
  if (time.zone?.tzid === 'UTC') return wallClockAsUtc(wallClock(time));
  const tzid: unknown = property.getFirstParameter('tzid');
  if (typeof tzid === 'string' && tzid) {
    const ianaName = tzid.replace(/^\/+/, '');
    if (isValidTimeZone(ianaName)) return zonedTimeToInstant(wallClock(time), ianaName);
    const zone = time.year <= MAX_FEED_ZONE_YEAR ? feedZone(tzid, context) : null;
    if (zone) return wallClockAsUtc(wallClock(time)) - zone.utcOffset(time) * 1000;
  }
  return zonedTimeToInstant(wallClock(time), context.timezone);
}

/** DATE values are already property-local nights; DATE-TIME values take the local date in the property zone. */
function localDate(time: IcalTime, property: IcalProperty, context: ParseContext): IsoDate {
  if (time.isDate) return dateOf(time);
  return todayIn(context.timezone, new Date(instantOf(time, property, context)));
}

function checkOutFor(
  event: IcalComponent,
  start: IcalTime,
  startProperty: IcalProperty,
  checkIn: IsoDate,
  context: ParseContext,
): IsoDate | null {
  const endProperty = event.getFirstProperty('dtend');
  const durationProperty = event.getFirstProperty('duration');
  if (endProperty && durationProperty) return null;
  if (endProperty) {
    const end = timeValue(endProperty);
    return end ? localDate(end, endProperty, context) : null;
  }
  if (durationProperty) {
    const duration = durationProperty.getFirstValue();
    if (!(duration instanceof ICAL.Duration)) return null;
    const seconds = duration.toSeconds();
    if (start.isDate) return addDays(checkIn, Math.floor(seconds / DAY_SECONDS));
    const end = instantOf(start, startProperty, context) + seconds * 1000;
    return todayIn(context.timezone, new Date(end));
  }
  // RFC 5545: a DATE start without an end is one day; a DATE-TIME start without an end has no length.
  return start.isDate ? addDays(checkIn, 1) : checkIn;
}

function text(event: IcalComponent, name: string): string | null {
  const value = event.getFirstPropertyValue(name);
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function eventUid(
  event: IcalComponent,
  checkIn: IsoDate,
  checkOut: IsoDate,
  summary: string | null,
): string {
  const uid = text(event, 'uid');
  // RFC 5545 requires a UID; for feeds that omit it, the dates and title identify the event.
  if (!uid) return `generated-${sha256(`${checkIn}|${checkOut}|${summary ?? ''}`).slice(0, 40)}`;
  return uid.length > MAX_UID_LENGTH ? `sha256-${sha256(uid)}` : uid;
}

function statusOf(event: IcalComponent): FeedEventStatus {
  const status = text(event, 'status')?.toUpperCase();
  if (status === 'CANCELLED') return 'cancelled';
  if (status === 'TENTATIVE') return 'tentative';
  return 'confirmed';
}

/** One VEVENT as a stay, or `null` when it is recurring, zero-length or malformed. */
function readEvent(event: IcalComponent, context: ParseContext): ParsedEvent | null {
  if (RECURRENCE_PROPERTIES.some((name) => event.hasProperty(name))) return null;
  const startProperty = event.getFirstProperty('dtstart');
  const start = timeValue(startProperty);
  if (!startProperty || !start) return null;
  const checkIn = localDate(start, startProperty, context);
  const checkOut = checkOutFor(event, start, startProperty, checkIn, context);
  if (!checkOut || !isIsoDate(checkIn) || !isIsoDate(checkOut) || checkOut <= checkIn) return null;
  const summary = text(event, 'summary');
  return {
    uid: eventUid(event, checkIn, checkOut, summary),
    checkIn,
    checkOut,
    summary,
    description: text(event, 'description'),
    status: statusOf(event),
  };
}

/**
 * Parses an iCalendar feed into stays in the property's time zone.
 * Throws `FeedFetchError('invalid_calendar')` when the body is not a complete
 * VCALENDAR; individual unusable events are counted as ignored instead.
 */
export function parseCalendar(body: Buffer, timezone: string): ParsedCalendar {
  const calendar = readCalendar(body);
  const context: ParseContext = {
    timezone,
    zoneDefinitions: zoneDefinitions(calendar),
    zones: new Map(),
    zoneBudget: MAX_FEED_ZONE_TRANSITIONS,
  };
  const components = calendar.getAllSubcomponents('vevent');
  const events: ParsedEvent[] = [];
  const seen = new Set<string>();
  let ignored = Math.max(0, components.length - MAX_FEED_EVENTS);

  for (const component of components.slice(0, MAX_FEED_EVENTS)) {
    let event: ParsedEvent | null;
    try {
      event = readEvent(component, context);
    } catch {
      // ical.js decodes values lazily and throws on malformed ones (e.g. DTSTART:2026XX01).
      // One broken event must not fail the feed: it is reported in the run's ignored count.
      event = null;
    }
    if (!event || seen.has(event.uid)) {
      ignored += 1;
      continue;
    }
    seen.add(event.uid);
    events.push(event);
  }
  return {
    total: components.length,
    events,
    ignored,
    truncated: components.length > MAX_FEED_EVENTS,
  };
}
