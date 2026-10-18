import type { Property as PropertyDto } from '@stayledger/contracts';
import type { PropertyRecord } from './property.schema.js';

export type PropertyStats = PropertyDto['stats'];

/** Stats of a property without connections, stays, conflicts or compliance settings. */
export const EMPTY_PROPERTY_STATS: PropertyStats = {
  connections: 0,
  syncHealth: null,
  upcomingReservations: 0,
  openConflicts: 0,
  complianceLevel: 'not_tracked',
};

export function toPropertyDto(property: PropertyRecord, stats: PropertyStats): PropertyDto {
  return {
    id: property._id.toHexString(),
    name: property.name,
    nickname: property.nickname ?? null,
    address: {
      line1: property.address.line1 ?? null,
      city: property.address.city,
      region: property.address.region ?? null,
      postalCode: property.address.postalCode ?? null,
      country: property.address.country,
    },
    timezone: property.timezone,
    unitType: property.unitType,
    bedrooms: property.bedrooms ?? null,
    maxGuests: property.maxGuests ?? null,
    color: property.color,
    status: property.status,
    isDemo: property.isDemo,
    stats,
    createdAt: property.createdAt.toISOString(),
    updatedAt: property.updatedAt.toISOString(),
  };
}
