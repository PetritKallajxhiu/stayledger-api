import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Paginated, SyncRun } from '@stayledger/contracts';
import { type TenantContext, Tenant } from '../../common/http/request-context.js';
import { OrgScoped, RequirePermission } from '../../tenancy/decorators.js';
import { SyncRunListQueryDto } from './sync-run.dto.js';
import { SyncRunsService } from './sync-runs.service.js';

@ApiTags('calendar-connections')
@OrgScoped()
@Controller('orgs/:orgId/sync-runs')
export class SyncRunsController {
  constructor(private readonly runs: SyncRunsService) {}

  /** Fetch history of the workspace's calendar connections, newest first. */
  @RequirePermission('channels:read')
  @Get()
  list(
    @Tenant() tenant: TenantContext,
    @Query() query: SyncRunListQueryDto,
  ): Promise<Paginated<SyncRun>> {
    return this.runs.list(tenant, query);
  }
}
