import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Paginated, Property } from '@stayledger/contracts';
import { type TenantContext, Tenant } from '../common/http/request-context.js';
import { ParseObjectIdPipe } from '../common/mongo/object-id.js';
import { OrgScoped, RequirePermission } from '../tenancy/decorators.js';
import { CreatePropertyDto, PropertyListQueryDto, UpdatePropertyDto } from './dto.js';
import { PropertiesService } from './properties.service.js';

@ApiTags('properties')
@OrgScoped()
@Controller('orgs/:orgId/properties')
export class PropertiesController {
  constructor(private readonly properties: PropertiesService) {}

  /** Active properties by default, sorted by name, with stats for list views. */
  @RequirePermission('properties:read')
  @Get()
  list(
    @Tenant() tenant: TenantContext,
    @Query() query: PropertyListQueryDto,
  ): Promise<Paginated<Property>> {
    return this.properties.list(tenant, query);
  }

  /** Adds a property, within the plan's limit of active properties. */
  @RequirePermission('properties:write')
  @Post()
  create(@Tenant() tenant: TenantContext, @Body() dto: CreatePropertyDto): Promise<Property> {
    return this.properties.create(tenant, dto);
  }

  @RequirePermission('properties:read')
  @Get(':propertyId')
  get(
    @Tenant() tenant: TenantContext,
    @Param('propertyId', ParseObjectIdPipe) propertyId: string,
  ): Promise<Property> {
    return this.properties.get(tenant, propertyId);
  }

  @RequirePermission('properties:write')
  @Patch(':propertyId')
  update(
    @Tenant() tenant: TenantContext,
    @Param('propertyId', ParseObjectIdPipe) propertyId: string,
    @Body() dto: UpdatePropertyDto,
  ): Promise<Property> {
    return this.properties.update(tenant, propertyId, dto);
  }

  /** Hides the property from calendars and frees a plan slot; history is kept. */
  @RequirePermission('properties:write')
  @Post(':propertyId/archive')
  @HttpCode(HttpStatus.OK)
  archive(
    @Tenant() tenant: TenantContext,
    @Param('propertyId', ParseObjectIdPipe) propertyId: string,
  ): Promise<Property> {
    return this.properties.archive(tenant, propertyId);
  }

  /** Re-activates an archived property, within the plan's limit. */
  @RequirePermission('properties:write')
  @Post(':propertyId/restore')
  @HttpCode(HttpStatus.OK)
  restore(
    @Tenant() tenant: TenantContext,
    @Param('propertyId', ParseObjectIdPipe) propertyId: string,
  ): Promise<Property> {
    return this.properties.restore(tenant, propertyId);
  }
}
