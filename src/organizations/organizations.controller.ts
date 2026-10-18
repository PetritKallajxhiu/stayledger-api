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
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type {
  Invitation,
  InvitationPreview,
  Member,
  MembershipSummary,
  OnboardingStatus,
  Organization,
} from '@stayledger/contracts';
import {
  type AuthContext,
  CurrentAuth,
  Public,
  type TenantContext,
  Tenant,
} from '../common/http/request-context.js';
import { ParseObjectIdPipe } from '../common/mongo/object-id.js';
import { OrgScoped, RequirePermission } from '../tenancy/decorators.js';
import {
  AcceptInvitationDto,
  CreateInvitationDto,
  CreateOrganizationDto,
  UpdateMemberDto,
  UpdateOrganizationDto,
} from './dto.js';
import { InvitationsService } from './invitations.service.js';
import { MembersService } from './members.service.js';
import { OrganizationsService } from './organizations.service.js';

/** Workspaces the signed-in user belongs to, and creating new ones. */
@ApiTags('organizations')
@ApiCookieAuth()
@Controller('orgs')
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext): Promise<MembershipSummary[]> {
    return this.organizations.listForUser(auth);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post()
  create(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: CreateOrganizationDto,
  ): Promise<Organization> {
    return this.organizations.create(auth, dto);
  }
}

/** One workspace: settings, setup progress, members and invitations. */
@ApiTags('organizations')
@OrgScoped()
@Controller('orgs/:orgId')
export class OrganizationController {
  constructor(
    private readonly organizations: OrganizationsService,
    private readonly members: MembersService,
    private readonly invitations: InvitationsService,
  ) {}

  @RequirePermission('org:read')
  @Get()
  get(@Tenant() tenant: TenantContext): Promise<Organization> {
    return this.organizations.get(tenant);
  }

  @RequirePermission('org:update')
  @Patch()
  update(
    @Tenant() tenant: TenantContext,
    @Body() dto: UpdateOrganizationDto,
  ): Promise<Organization> {
    return this.organizations.update(tenant, dto);
  }

  @RequirePermission('org:read')
  @Get('onboarding')
  onboarding(@Tenant() tenant: TenantContext): Promise<OnboardingStatus> {
    return this.organizations.onboarding(tenant);
  }

  @RequirePermission('members:read')
  @Get('members')
  listMembers(@Tenant() tenant: TenantContext): Promise<Member[]> {
    return this.members.list(tenant);
  }

  @RequirePermission('members:manage')
  @Patch('members/:memberId')
  updateMember(
    @Tenant() tenant: TenantContext,
    @Param('memberId', ParseObjectIdPipe) memberId: string,
    @Body() dto: UpdateMemberDto,
  ): Promise<Member> {
    return this.members.updateRole(tenant, memberId, dto.role);
  }

  /** Removes a member; any member may remove themselves to leave the workspace. */
  @RequirePermission('org:read')
  @Delete('members/:memberId')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeMember(
    @Tenant() tenant: TenantContext,
    @Param('memberId', ParseObjectIdPipe) memberId: string,
  ): Promise<void> {
    return this.members.remove(tenant, memberId);
  }

  @RequirePermission('members:read')
  @Get('invitations')
  listInvitations(@Tenant() tenant: TenantContext): Promise<Invitation[]> {
    return this.invitations.list(tenant);
  }

  @RequirePermission('members:manage')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('invitations')
  invite(@Tenant() tenant: TenantContext, @Body() dto: CreateInvitationDto): Promise<Invitation> {
    return this.invitations.create(tenant, dto);
  }

  @RequirePermission('members:manage')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('invitations/:invitationId/resend')
  @HttpCode(HttpStatus.OK)
  resendInvitation(
    @Tenant() tenant: TenantContext,
    @Param('invitationId', ParseObjectIdPipe) invitationId: string,
  ): Promise<Invitation> {
    return this.invitations.resend(tenant, invitationId);
  }

  @RequirePermission('members:manage')
  @Delete('invitations/:invitationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  revokeInvitation(
    @Tenant() tenant: TenantContext,
    @Param('invitationId', ParseObjectIdPipe) invitationId: string,
  ): Promise<void> {
    return this.invitations.revoke(tenant, invitationId);
  }
}

/** Invitation links opened from email. */
@ApiTags('organizations')
@Controller('invitations')
export class InvitationLinksController {
  constructor(private readonly invitations: InvitationsService) {}

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get(':token')
  preview(@Param('token') token: string): Promise<InvitationPreview> {
    return this.invitations.preview(token);
  }

  @ApiCookieAuth()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('accept')
  @HttpCode(HttpStatus.OK)
  accept(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: AcceptInvitationDto,
  ): Promise<MembershipSummary> {
    return this.invitations.accept(auth, dto.token);
  }
}
