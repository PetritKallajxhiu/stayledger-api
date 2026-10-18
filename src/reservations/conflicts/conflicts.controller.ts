import { Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Conflict, Paginated } from '@stayledger/contracts';
import { type TenantContext, Tenant } from '../../common/http/request-context.js';
import { ParseObjectIdPipe } from '../../common/mongo/object-id.js';
import { OrgScoped, RequirePermission } from '../../tenancy/decorators.js';
import { ConflictsService } from './conflicts.service.js';
import { ConflictListQueryDto } from './dto.js';

@ApiTags('conflicts')
@OrgScoped()
@Controller('orgs/:orgId/conflicts')
export class ConflictsController {
  constructor(private readonly conflicts: ConflictsService) {}

  /** Overlapping stays across platforms; open ones first, newest first. */
  @RequirePermission('reservations:read')
  @Get()
  list(
    @Tenant() tenant: TenantContext,
    @Query() query: ConflictListQueryDto,
  ): Promise<Paginated<Conflict>> {
    return this.conflicts.list(tenant, query);
  }

  /** Marks an open conflict as handled and resolves its alert. */
  @RequirePermission('reservations:write')
  @Post(':conflictId/dismiss')
  @HttpCode(HttpStatus.OK)
  dismiss(
    @Tenant() tenant: TenantContext,
    @Param('conflictId', ParseObjectIdPipe) conflictId: string,
  ): Promise<Conflict> {
    return this.conflicts.dismiss(tenant, conflictId);
  }
}
