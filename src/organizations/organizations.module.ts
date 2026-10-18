import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { UsersModule } from '../users/users.module.js';
import { EntitlementsService } from './entitlements.service.js';
import { InvitationsService } from './invitations.service.js';
import { MembersService } from './members.service.js';
import {
  InvitationLinksController,
  OrganizationController,
  OrganizationsController,
} from './organizations.controller.js';
import { OrganizationsService } from './organizations.service.js';
import { Invitation, InvitationSchema } from './schemas/invitation.schema.js';
import { Membership, MembershipSchema } from './schemas/membership.schema.js';
import { Organization, OrganizationSchema } from './schemas/organization.schema.js';

@Module({
  imports: [
    UsersModule,
    MongooseModule.forFeature([
      { name: Organization.name, schema: OrganizationSchema },
      { name: Membership.name, schema: MembershipSchema },
      { name: Invitation.name, schema: InvitationSchema },
    ]),
  ],
  controllers: [OrganizationsController, OrganizationController, InvitationLinksController],
  providers: [OrganizationsService, MembersService, InvitationsService, EntitlementsService],
  exports: [OrganizationsService, EntitlementsService],
})
export class OrganizationsModule {}
