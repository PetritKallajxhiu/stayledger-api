import { Injectable } from '@nestjs/common';
import type { CalendarProperty, CalendarResponse } from '@stayledger/contracts';
import { AppException } from '../common/http/app-exception.js';
import type { TenantContext } from '../common/http/request-context.js';
import { toObjectId } from '../common/mongo/object-id.js';
import { PropertiesService } from '../properties/properties.service.js';
import type { PropertyRecord } from '../properties/property.schema.js';
import { ConflictsService } from './conflicts/conflicts.service.js';
import type { CalendarQueryDto } from './dto.js';
import { ReservationsService } from './reservations.service.js';
import { calendarRangeErrors } from './stay-dates.js';

function toCalendarProperty(property: PropertyRecord): CalendarProperty {
  return {
    id: property._id.toHexString(),
    name: property.name,
    nickname: property.nickname ?? null,
    color: property.color,
    timezone: property.timezone,
  };
}

/** The multi-property timeline: active properties, their stays and open conflicts in a window. */
@Injectable()
export class CalendarService {
  constructor(
    private readonly properties: PropertiesService,
    private readonly reservations: ReservationsService,
    private readonly conflicts: ConflictsService,
  ) {}

  async calendar(tenant: TenantContext, query: CalendarQueryDto): Promise<CalendarResponse> {
    const rangeErrors = calendarRangeErrors(query.from, query.to);
    if (rangeErrors.length) throw AppException.validation(rangeErrors);

    const organizationId = tenant.organizationObjectId;
    const requested = query.propertyIds?.length
      ? [...new Set(query.propertyIds)].map(toObjectId)
      : undefined;
    if (requested) {
      const found = await this.properties.findRecords(organizationId, requested);
      if (found.length !== requested.length) {
        throw AppException.validation([
          { field: 'propertyIds', message: 'One or more properties do not exist.' },
        ]);
      }
    }

    const properties = await this.properties.listActiveRecords(organizationId, requested);
    const propertyIds = properties.map((property) => property._id);
    const [entries, conflicts] = await Promise.all([
      this.reservations.activeInRange(organizationId, propertyIds, query.from, query.to),
      this.conflicts.openInRange(organizationId, propertyIds, query.from, query.to),
    ]);
    return {
      from: query.from,
      to: query.to,
      properties: properties.map(toCalendarProperty),
      entries,
      conflicts,
    };
  }
}
