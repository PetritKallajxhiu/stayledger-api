import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Membership, MembershipSchema } from '../organizations/schemas/membership.schema.js';
import { Organization, OrganizationSchema } from '../organizations/schemas/organization.schema.js';
import { MembershipDirectory } from './membership-directory.js';
import { TenantGuard } from './tenant.guard.js';
import { TenantResolver } from './tenant-resolver.js';

/** Global so every feature module can use `@OrgScoped()` without extra imports. */
@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Membership.name, schema: MembershipSchema },
      { name: Organization.name, schema: OrganizationSchema },
    ]),
  ],
  providers: [TenantResolver, TenantGuard, MembershipDirectory],
  exports: [TenantResolver, TenantGuard, MembershipDirectory],
})
export class TenancyModule {}
