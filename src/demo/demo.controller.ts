import { Controller, Delete, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { DemoDataResult } from '@stayledger/contracts';
import { type TenantContext, Tenant } from '../common/http/request-context.js';
import { OrgScoped, RequirePermission } from '../tenancy/decorators.js';
import { DemoService } from './demo.service.js';

/** Sample properties, calendars and stays for exploring the product. */
@ApiTags('demo')
@OrgScoped()
@Controller('orgs/:orgId/demo-data')
export class DemoController {
  constructor(private readonly demo: DemoService) {}

  /** Loads the demo workspace; 409 when it is already loaded. */
  @RequirePermission('org:update')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post()
  load(@Tenant() tenant: TenantContext): Promise<DemoDataResult> {
    return this.demo.load(tenant);
  }

  /** Removes demo properties and everything attached to them; real data is untouched. */
  @RequirePermission('org:update')
  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Tenant() tenant: TenantContext): Promise<void> {
    return this.demo.remove(tenant);
  }
}
