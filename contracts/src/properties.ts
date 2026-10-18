import type { Id, IsoDateTime, PageQuery } from './common.js';
import type { ConnectionHealth } from './channels.js';
import type { ComplianceLevel } from './compliance.js';

export const PROPERTY_NAME_MAX_LENGTH = 120;

export const UNIT_TYPES = ['entire_home', 'private_room', 'shared_room', 'other'] as const;
export type UnitType = (typeof UNIT_TYPES)[number];

export const UNIT_TYPE_LABELS: Readonly<Record<UnitType, string>> = {
  entire_home: 'Entire home',
  private_room: 'Private room',
  shared_room: 'Shared room',
  other: 'Other',
};

export const PROPERTY_STATUSES = ['active', 'archived'] as const;
export type PropertyStatus = (typeof PROPERTY_STATUSES)[number];

/** Palette used to tell properties apart in the calendar. */
export const PROPERTY_COLORS = [
  '#0F766E',
  '#B45309',
  '#4338CA',
  '#BE185D',
  '#047857',
  '#9333EA',
  '#0369A1',
  '#A16207',
] as const;

export interface PropertyAddress {
  line1: string | null;
  city: string;
  region: string | null;
  postalCode: string | null;
  /** ISO 3166-1 alpha-2. */
  country: string;
}

export interface Property {
  id: Id;
  name: string;
  /** Short internal name shown in dense views, e.g. "Canal 2B". */
  nickname: string | null;
  address: PropertyAddress;
  /** IANA time zone; stay dates are interpreted in this zone. */
  timezone: string;
  unitType: UnitType;
  bedrooms: number | null;
  maxGuests: number | null;
  color: string;
  status: PropertyStatus;
  /** Demo properties are removed together with the rest of the demo data. */
  isDemo: boolean;
  /** Aggregates for list views. */
  stats: {
    connections: number;
    /** Worst health across this property's calendar connections; `null` without connections. */
    syncHealth: ConnectionHealth | null;
    upcomingReservations: number;
    openConflicts: number;
    complianceLevel: ComplianceLevel;
  };
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export interface CreatePropertyRequest {
  name: string;
  nickname?: string | null;
  address: {
    line1?: string | null;
    city: string;
    region?: string | null;
    postalCode?: string | null;
    country: string;
  };
  timezone: string;
  unitType: UnitType;
  bedrooms?: number | null;
  maxGuests?: number | null;
  color?: string;
}

export type UpdatePropertyRequest = Partial<CreatePropertyRequest>;

export const PROPERTY_SORTS = ['name', '-name', 'createdAt', '-createdAt'] as const;
export type PropertySort = (typeof PROPERTY_SORTS)[number];

export interface PropertyListQuery extends PageQuery {
  search?: string;
  status?: PropertyStatus;
  sort?: PropertySort;
}
