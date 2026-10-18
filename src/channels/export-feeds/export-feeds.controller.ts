import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { ExportFeed } from '@stayledger/contracts';
import { type TenantContext, Tenant } from '../../common/http/request-context.js';
import { ParseObjectIdPipe } from '../../common/mongo/object-id.js';
import { OrgScoped, RequirePermission } from '../../tenancy/decorators.js';
import {
  CreateExportFeedDto,
  ExportFeedListQueryDto,
  UpdateExportFeedDto,
} from './export-feed.dto.js';
import { ExportFeedsService } from './export-feeds.service.js';

@ApiTags('export-feeds')
@OrgScoped()
@Controller('orgs/:orgId/export-feeds')
export class ExportFeedsController {
  constructor(private readonly feeds: ExportFeedsService) {}

  @RequirePermission('channels:read')
  @Get()
  list(
    @Tenant() tenant: TenantContext,
    @Query() query: ExportFeedListQueryDto,
  ): Promise<ExportFeed[]> {
    return this.feeds.list(tenant, query);
  }

  /** One feed per property and destination platform; the URL ends in `.ics`. */
  @RequirePermission('channels:write')
  @Post()
  create(@Tenant() tenant: TenantContext, @Body() dto: CreateExportFeedDto): Promise<ExportFeed> {
    return this.feeds.create(tenant, dto);
  }

  @RequirePermission('channels:write')
  @Patch(':feedId')
  update(
    @Tenant() tenant: TenantContext,
    @Param('feedId', ParseObjectIdPipe) feedId: string,
    @Body() dto: UpdateExportFeedDto,
  ): Promise<ExportFeed> {
    return this.feeds.update(tenant, feedId, dto);
  }

  /**
   * The URL stops working at once. For 48 hours the platform's copies of our
   * events are still recognised as echoes, so they do not show as double
   * bookings before the platform drops them.
   */
  @RequirePermission('channels:write')
  @Delete(':feedId')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Tenant() tenant: TenantContext,
    @Param('feedId', ParseObjectIdPipe) feedId: string,
  ): Promise<void> {
    return this.feeds.remove(tenant, feedId);
  }

  /** Issues a new secret URL; the old one stops working immediately. */
  @RequirePermission('channels:write')
  @Post(':feedId/regenerate')
  @HttpCode(HttpStatus.OK)
  regenerate(
    @Tenant() tenant: TenantContext,
    @Param('feedId', ParseObjectIdPipe) feedId: string,
  ): Promise<ExportFeed> {
    return this.feeds.regenerate(tenant, feedId);
  }
}
