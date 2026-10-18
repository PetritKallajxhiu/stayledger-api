import { Body, Controller, Get, Param, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { ComplianceOverview, ComplianceStatus } from '@stayledger/contracts';
import { type TenantContext, Tenant } from '../common/http/request-context.js';
import { ParseObjectIdPipe } from '../common/mongo/object-id.js';
import { OrgScoped, RequirePermission } from '../tenancy/decorators.js';
import { ComplianceService } from './compliance.service.js';
import { ComplianceYearQueryDto, UpdatePropertyComplianceDto } from './dto.js';

/** Night caps and registration numbers, counted across every channel. */
@ApiTags('compliance')
@OrgScoped()
@Controller('orgs/:orgId')
export class ComplianceController {
  constructor(private readonly compliance: ComplianceService) {}

  /** Status of every active property for one calendar year, tracked properties first. */
  @RequirePermission('compliance:read')
  @Get('compliance')
  overview(
    @Tenant() tenant: TenantContext,
    @Query() query: ComplianceYearQueryDto,
  ): Promise<ComplianceOverview> {
    return this.compliance.overview(tenant, query.year);
  }

  /** Status of one property; untracked properties report `not_tracked` with default settings. */
  @RequirePermission('compliance:read')
  @Get('properties/:propertyId/compliance')
  get(
    @Tenant() tenant: TenantContext,
    @Param('propertyId', ParseObjectIdPipe) propertyId: string,
    @Query() query: ComplianceYearQueryDto,
  ): Promise<ComplianceStatus> {
    return this.compliance.forProperty(tenant, propertyId, query.year);
  }

  /** Saves the property's rule, cap, registration number and enforcement settings. */
  @RequirePermission('compliance:write')
  @Put('properties/:propertyId/compliance')
  update(
    @Tenant() tenant: TenantContext,
    @Param('propertyId', ParseObjectIdPipe) propertyId: string,
    @Body() dto: UpdatePropertyComplianceDto,
  ): Promise<ComplianceStatus> {
    return this.compliance.update(tenant, propertyId, dto);
  }
}
