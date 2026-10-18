import { Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { ActivityEvent, Alert, Paginated } from '@stayledger/contracts';
import { ActivityService } from '../activity/activity.service.js';
import { type TenantContext, Tenant } from '../common/http/request-context.js';
import { ParseObjectIdPipe } from '../common/mongo/object-id.js';
import { OrgScoped, RequirePermission } from '../tenancy/decorators.js';
import { AlertsService } from './alerts.service.js';
import { ActivityListQueryDto, AlertListQueryDto } from './dto.js';

@ApiTags('alerts')
@OrgScoped()
@Controller('orgs/:orgId')
export class AlertsController {
  constructor(
    private readonly alerts: AlertsService,
    private readonly activity: ActivityService,
  ) {}

  @RequirePermission('alerts:read')
  @Get('alerts')
  list(
    @Tenant() tenant: TenantContext,
    @Query() query: AlertListQueryDto,
  ): Promise<Paginated<Alert>> {
    return this.alerts.list(tenant, query);
  }

  /** Marks an open alert as seen by the team. It still resolves automatically when the condition clears. */
  @RequirePermission('alerts:manage')
  @Post('alerts/:alertId/acknowledge')
  @HttpCode(HttpStatus.OK)
  acknowledge(
    @Tenant() tenant: TenantContext,
    @Param('alertId', ParseObjectIdPipe) alertId: string,
  ): Promise<Alert> {
    return this.alerts.acknowledge(tenant, alertId);
  }

  @RequirePermission('activity:read')
  @Get('activity')
  listActivity(
    @Tenant() tenant: TenantContext,
    @Query() query: ActivityListQueryDto,
  ): Promise<Paginated<ActivityEvent>> {
    return this.activity.list(tenant, query);
  }
}
