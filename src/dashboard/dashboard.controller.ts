import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { DashboardSummary } from '@stayledger/contracts';
import { type TenantContext, Tenant } from '../common/http/request-context.js';
import { OrgScoped, RequirePermission } from '../tenancy/decorators.js';
import { DashboardService } from './dashboard.service.js';

@ApiTags('dashboard')
@OrgScoped()
@Controller('orgs/:orgId')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  /** Today's arrivals and departures, feed health, occupancy, alerts and compliance at a glance. */
  @RequirePermission('org:read')
  @Get('dashboard')
  summary(@Tenant() tenant: TenantContext): Promise<DashboardSummary> {
    return this.dashboard.summary(tenant);
  }
}
