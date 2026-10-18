import {
  addDays,
  type BlockReason,
  type ChannelKey,
  type IsoDate,
  JURISDICTIONS,
  type JurisdictionCode,
  PROPERTY_COLORS,
  type UnitType,
} from '@stayledger/contracts';

/**
 * The demo workspace, shared with the channels module that serves the demo
 * calendar feeds (`demo://<scenario>/<channel>`). Dates are offsets from
 * today in each property's time zone, so the demo always looks current.
 */

export type DemoScenarioKey = 'canal' | 'shoreditch' | 'marais' | 'lisbon';

export interface DemoManualEntry {
  kind: 'reservation' | 'block';
  /** Offsets in days from today, checkout exclusive. */
  from: number;
  to: number;
  guestName?: string;
  blockReason?: BlockReason;
  notes: string;
}

export interface DemoCompliance {
  jurisdiction: JurisdictionCode;
  registrationNumber: string | null;
  enforceInExportFeeds: boolean;
  bufferNights: number;
  /** Nights the current year should add up to; prior nights make up the difference. */
  targetNights: number;
}

export interface DemoProperty {
  scenario: DemoScenarioKey;
  name: string;
  nickname: string;
  city: string;
  country: string;
  timezone: string;
  unitType: UnitType;
  bedrooms: number;
  maxGuests: number;
  color: string;
  /** Calendar connections, one demo feed each. */
  channels: ChannelKey[];
  manualEntries: DemoManualEntry[];
  compliance: DemoCompliance | null;
  exportDestinations: ChannelKey[];
}

const LONDON_CAP = JURISDICTIONS['GB-LND'].capNights ?? 90;

export const DEMO_PROPERTIES: readonly DemoProperty[] = [
  {
    scenario: 'canal',
    name: 'Canal House Loft',
    nickname: 'Canal Loft',
    city: 'Amsterdam',
    country: 'NL',
    timezone: 'Europe/Amsterdam',
    unitType: 'entire_home',
    bedrooms: 2,
    maxGuests: 4,
    color: PROPERTY_COLORS[0],
    channels: ['airbnb', 'booking_com'],
    manualEntries: [
      { kind: 'block', from: 50, to: 53, blockReason: 'owner_stay', notes: 'Owner stay (demo)' },
    ],
    compliance: {
      jurisdiction: 'NL-AMS',
      registrationNumber: '0363 1234 5678 9012',
      enforceInExportFeeds: false,
      bufferNights: 2,
      targetNights: 24,
    },
    exportDestinations: ['airbnb', 'booking_com'],
  },
  {
    scenario: 'shoreditch',
    name: 'Shoreditch Studio',
    nickname: 'Shoreditch',
    city: 'London',
    country: 'GB',
    timezone: 'Europe/London',
    unitType: 'entire_home',
    bedrooms: 1,
    maxGuests: 2,
    color: PROPERTY_COLORS[1],
    channels: ['airbnb', 'vrbo', 'booking_com'],
    manualEntries: [
      {
        kind: 'reservation',
        from: 40,
        to: 44,
        guestName: 'Direct guest (demo)',
        notes: 'Booked directly by a returning guest (demo)',
      },
    ],
    compliance: {
      jurisdiction: 'GB-LND',
      registrationNumber: null,
      enforceInExportFeeds: true,
      bufferNights: 2,
      // One night short of the cap: at the limit, with export feeds closing the year.
      targetNights: LONDON_CAP - 1,
    },
    exportDestinations: ['airbnb', 'vrbo', 'booking_com'],
  },
  {
    scenario: 'marais',
    name: 'Marais Apartment',
    nickname: 'Marais',
    city: 'Paris',
    country: 'FR',
    timezone: 'Europe/Paris',
    unitType: 'entire_home',
    bedrooms: 1,
    maxGuests: 3,
    color: PROPERTY_COLORS[2],
    channels: ['airbnb', 'booking_com'],
    manualEntries: [
      {
        kind: 'block',
        from: 30,
        to: 32,
        blockReason: 'maintenance',
        notes: 'Boiler service (demo)',
      },
    ],
    compliance: {
      jurisdiction: 'FR-PAR',
      // Deliberately missing, so the workspace shows a registration alert.
      registrationNumber: null,
      enforceInExportFeeds: false,
      bufferNights: 2,
      targetNights: 40,
    },
    exportDestinations: ['airbnb'],
  },
  {
    scenario: 'lisbon',
    name: 'Lisbon Garden House',
    nickname: 'Lisbon',
    city: 'Lisbon',
    country: 'PT',
    timezone: 'Europe/Lisbon',
    unitType: 'entire_home',
    bedrooms: 3,
    maxGuests: 6,
    color: PROPERTY_COLORS[3],
    // The Holidu feed always fails, like a link the platform has reset.
    channels: ['airbnb', 'vrbo', 'holidu'],
    manualEntries: [],
    compliance: null,
    // No export feeds, so the Airbnb/Vrbo overlap is a genuine double booking.
    exportDestinations: [],
  },
];

export function demoFeedUrl(scenario: DemoScenarioKey, channel: ChannelKey): string {
  return `demo://${scenario}/${channel}`;
}

export function demoStayDates(today: IsoDate, entry: Pick<DemoManualEntry, 'from' | 'to'>) {
  return { checkIn: addDays(today, entry.from), checkOut: addDays(today, entry.to) };
}

/** Prior nights that bring this year's total to the target, never negative. */
export function demoPriorNights(targetNights: number, bookedNightsThisYear: number): number {
  return Math.max(0, targetNights - bookedNightsThisYear);
}
