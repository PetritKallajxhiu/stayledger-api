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
import { ApiTags, ApiTooManyRequestsResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { ChannelConnection, SyncRun, TestFeedResult } from '@stayledger/contracts';
import { type TenantContext, Tenant } from '../../common/http/request-context.js';
import { ParseObjectIdPipe } from '../../common/mongo/object-id.js';
import { OrgScoped, RequirePermission } from '../../tenancy/decorators.js';
import {
  ConnectionListQueryDto,
  CreateConnectionDto,
  TestFeedDto,
  UpdateConnectionDto,
} from './connection.dto.js';
import { ConnectionRemovalService } from './connection-removal.service.js';
import { ConnectionsService } from './connections.service.js';
import { FeedTestService } from './feed-test.service.js';

@ApiTags('calendar-connections')
@OrgScoped()
@Controller('orgs/:orgId/connections')
export class ConnectionsController {
  constructor(
    private readonly connections: ConnectionsService,
    private readonly removal: ConnectionRemovalService,
    private readonly feedTest: FeedTestService,
  ) {}

  @RequirePermission('channels:read')
  @Get()
  list(
    @Tenant() tenant: TenantContext,
    @Query() query: ConnectionListQueryDto,
  ): Promise<ChannelConnection[]> {
    return this.connections.list(tenant, query);
  }

  /** Connects a platform calendar to a property; the first sync starts in the background. */
  @RequirePermission('channels:write')
  @Post()
  create(
    @Tenant() tenant: TenantContext,
    @Body() dto: CreateConnectionDto,
  ): Promise<ChannelConnection> {
    return this.connections.create(tenant, dto);
  }

  /** Fetches and reads a link without saving it. Failures are reported in the body with HTTP 200. */
  @RequirePermission('channels:write')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('test')
  @HttpCode(HttpStatus.OK)
  test(@Tenant() tenant: TenantContext, @Body() dto: TestFeedDto): Promise<TestFeedResult> {
    return this.feedTest.test(tenant, dto);
  }

  @RequirePermission('channels:read')
  @Get(':connectionId')
  get(
    @Tenant() tenant: TenantContext,
    @Param('connectionId', ParseObjectIdPipe) connectionId: string,
  ): Promise<ChannelConnection> {
    return this.connections.get(tenant, connectionId);
  }

  /** Renames, pauses/resumes, or replaces the feed link (which resets the sync state). */
  @RequirePermission('channels:write')
  @Patch(':connectionId')
  update(
    @Tenant() tenant: TenantContext,
    @Param('connectionId', ParseObjectIdPipe) connectionId: string,
    @Body() dto: UpdateConnectionDto,
  ): Promise<ChannelConnection> {
    return this.connections.update(tenant, connectionId, dto);
  }

  /** Disconnects the feed and removes its upcoming entries; past stays are kept. */
  @RequirePermission('channels:write')
  @Delete(':connectionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Tenant() tenant: TenantContext,
    @Param('connectionId', ParseObjectIdPipe) connectionId: string,
  ): Promise<void> {
    return this.removal.remove(tenant, connectionId);
  }

  /** Syncs now and returns the run. Limited to one manual sync per connection per minute. */
  @RequirePermission('channels:sync')
  @ApiTooManyRequestsResponse({ description: 'Synced less than a minute ago.' })
  @Post(':connectionId/sync')
  @HttpCode(HttpStatus.OK)
  sync(
    @Tenant() tenant: TenantContext,
    @Param('connectionId', ParseObjectIdPipe) connectionId: string,
  ): Promise<SyncRun> {
    return this.connections.syncNow(tenant, connectionId);
  }
}
