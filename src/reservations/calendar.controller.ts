import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { CalendarResponse } from '@stayledger/contracts';
import { type TenantContext, Tenant } from '../common/http/request-context.js';
import { OrgScoped, RequirePermission } from '../tenancy/decorators.js';
import { CalendarService } from './calendar.service.js';
import { CalendarQueryDto } from './dto.js';

@ApiTags('calendar')
@OrgScoped()
@Controller('orgs/:orgId/calendar')
export class CalendarController {
  constructor(private readonly calendar: CalendarService) {}

  /** Active properties (by name), stays and open conflicts in [from, to); at most 120 days. */
  @RequirePermission('reservations:read')
  @Get()
  get(
    @Tenant() tenant: TenantContext,
    @Query() query: CalendarQueryDto,
  ): Promise<CalendarResponse> {
    return this.calendar.calendar(tenant, query);
  }
}
