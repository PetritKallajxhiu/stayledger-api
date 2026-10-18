import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  canAssignRole,
  hasPermission,
  INVITATION_TTL_DAYS,
  type Invitation as InvitationDto,
  type InvitationPreview,
  type MembershipSummary,
  ROLE_LABELS,
  ROLES,
  type Role,
} from '@stayledger/contracts';
import type { Model, QueryFilter, Types } from 'mongoose';
import { ActivityService } from '../activity/activity.service.js';
import { CryptoService } from '../common/crypto/crypto.service.js';
import { AppException } from '../common/http/app-exception.js';
import type { AuthContext, TenantContext } from '../common/http/request-context.js';
import { toObjectId } from '../common/mongo/object-id.js';
import { Clock } from '../common/time/clock.js';
import { AppConfig } from '../config/app-config.js';
import { MailService } from '../mail/mail.service.js';
import { mailTemplates } from '../mail/templates.js';
import { scoped } from '../tenancy/tenant-scope.js';
import { normalizeEmail, UsersService } from '../users/users.service.js';
import type { CreateInvitationDto } from './dto.js';
import { EntitlementsService } from './entitlements.service.js';
import { Invitation, type InvitationRecord } from './schemas/invitation.schema.js';
import { Membership, type MembershipRecord } from './schemas/membership.schema.js';
import { Organization, type OrganizationRecord } from './schemas/organization.schema.js';

const DAY_MS = 86_400_000;
/** How long revoked, accepted and expired invitations stay visible in the list. */
const HISTORY_DAYS = 30;

@Injectable()
export class InvitationsService {
  constructor(
    @InjectModel(Invitation.name) private readonly invitations: Model<Invitation>,
    @InjectModel(Membership.name) private readonly memberships: Model<Membership>,
    @InjectModel(Organization.name) private readonly organizations: Model<Organization>,
    private readonly users: UsersService,
    private readonly entitlements: EntitlementsService,
    private readonly activity: ActivityService,
    private readonly crypto: CryptoService,
    private readonly mail: MailService,
    private readonly config: AppConfig,
    private readonly clock: Clock,
  ) {}

  async list(tenant: TenantContext): Promise<InvitationDto[]> {
    const since = new Date(this.clock.now().getTime() - HISTORY_DAYS * DAY_MS);
    const filter: QueryFilter<Invitation> = {
      organizationId: tenant.organizationObjectId,
      $or: [{ status: 'pending' }, { updatedAt: { $gte: since } }],
    };
    const invitations = await this.invitations
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .lean<InvitationRecord[]>();
    return this.toDtos(invitations);
  }

  async create(tenant: TenantContext, dto: CreateInvitationDto): Promise<InvitationDto> {
    if (!canAssignRole(tenant.role, dto.role)) throw this.roleAboveOwn();
    const email = normalizeEmail(dto.email);

    const existingUser = await this.users.findByEmail(email);
    if (
      existingUser &&
      (await this.memberships.exists(scoped(tenant, { userId: existingUser._id })))
    ) {
      throw AppException.conflict(`${email} is already a member of this workspace.`);
    }
    if (
      await this.invitations.exists(
        scoped(tenant, { email, status: 'pending', expiresAt: { $gt: this.clock.now() } }),
      )
    ) {
      throw AppException.conflict(`${email} already has a pending invitation. Resend it instead.`);
    }
    // An expired pending invitation would block the unique index; retire it first.
    await this.invitations.updateMany(scoped(tenant, { email, status: 'pending' }), {
      $set: { status: 'expired' },
    });

    const pending = await this.invitations.countDocuments(
      scoped(tenant, { status: 'pending', expiresAt: { $gt: this.clock.now() } }),
    );
    await this.entitlements.assertCanInvite(tenant.organizationObjectId, pending);

    const token = this.crypto.token(32);
    const created = await this.invitations.create({
      organizationId: tenant.organizationObjectId,
      email,
      role: dto.role,
      tokenHash: this.crypto.hashToken(token),
      status: 'pending',
      invitedBy: toObjectId(tenant.userId),
      expiresAt: this.expiry(),
    });
    const invitation = created.toObject<InvitationRecord>();
    await this.sendInvitation(tenant, invitation, token);
    await this.activity.byMember(tenant, {
      type: 'member.invited',
      summary: `${email} invited as ${ROLE_LABELS[dto.role]}`,
      entity: { type: 'member', id: invitation._id },
    });
    return (await this.toDtos([invitation]))[0]!;
  }

  /**
   * Issues a fresh link (the old one stops working) and extends the expiry.
   * The new link is sent on the resender's authority, so like inviting it
   * needs a role at least as high as the invitation's, and the resender
   * becomes its inviter. An expired invitation no longer holds a seat, so
   * reviving it needs a free one.
   */
  async resend(tenant: TenantContext, invitationId: string): Promise<InvitationDto> {
    const now = this.clock.now();
    const current = await this.invitations
      .findOne(scoped(tenant, { _id: toObjectId(invitationId), status: 'pending' }))
      .lean<InvitationRecord>();
    if (!current) throw AppException.notFound('Invitation');
    if (!canAssignRole(tenant.role, current.role)) throw this.roleAboveOwn();
    if (current.expiresAt <= now) {
      const pending = await this.invitations.countDocuments(
        scoped(tenant, { _id: { $ne: current._id }, status: 'pending', expiresAt: { $gt: now } }),
      );
      await this.entitlements.assertCanInvite(tenant.organizationObjectId, pending);
    }

    const token = this.crypto.token(32);
    const updated = await this.invitations
      .findOneAndUpdate(
        scoped(tenant, { _id: current._id, status: 'pending' }),
        {
          $set: {
            tokenHash: this.crypto.hashToken(token),
            expiresAt: this.expiry(),
            invitedBy: toObjectId(tenant.userId),
          },
        },
        { returnDocument: 'after' },
      )
      .lean<InvitationRecord>();
    if (!updated) throw AppException.notFound('Invitation');
    await this.sendInvitation(tenant, updated, token);
    return (await this.toDtos([updated]))[0]!;
  }

  async revoke(tenant: TenantContext, invitationId: string): Promise<void> {
    const result = await this.invitations.updateOne(
      scoped(tenant, { _id: toObjectId(invitationId), status: 'pending' }),
      { $set: { status: 'revoked' } },
    );
    if (result.matchedCount === 0) throw AppException.notFound('Invitation');
  }

  /**
   * Revokes the pending invitations `inviterId` sent that their new `role` no
   * longer allows them to send: all of them once they lose `members:manage`
   * or leave (`null`). Access granted on someone's authority must not outlive it.
   */
  async revokeSentBy(
    tenant: Pick<TenantContext, 'organizationObjectId'>,
    inviterId: Types.ObjectId,
    role: Role | null,
  ): Promise<void> {
    const allowed =
      role && hasPermission(role, 'members:manage')
        ? ROLES.filter((invited) => canAssignRole(role, invited))
        : [];
    await this.invitations.updateMany(
      scoped(tenant, { invitedBy: inviterId, status: 'pending', role: { $nin: allowed } }),
      { $set: { status: 'revoked' } },
    );
  }

  /** Public details for the invitation page. Invalid, used and expired links all look the same. */
  async preview(token: string): Promise<InvitationPreview> {
    const invitation = await this.findLive(token);
    const [organization, inviter, account] = await Promise.all([
      this.organizations.findById(invitation.organizationId).lean<OrganizationRecord>(),
      this.users.findById(invitation.invitedBy.toHexString()),
      this.users.findByEmail(invitation.email),
    ]);
    if (!organization) throw this.invalidInvitation();
    return {
      organizationName: organization.name,
      inviterName: inviter?.name ?? 'A teammate',
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt.toISOString(),
      accountExists: account !== null,
    };
  }

  /** Joins the workspace. The signed-in user's verified email must match the invited address. */
  async accept(auth: AuthContext, token: string): Promise<MembershipSummary> {
    const invitation = await this.findLive(token);
    if (normalizeEmail(auth.user.email) !== invitation.email || !auth.user.emailVerified) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'invitation_email_mismatch',
        `This invitation was sent to ${invitation.email}. Sign in with that address to accept it.`,
      );
    }
    const organization = await this.organizations
      .findById(invitation.organizationId)
      .lean<OrganizationRecord>();
    if (!organization) throw this.invalidInvitation();

    const userId = toObjectId(auth.user.id);
    let membership = await this.memberships
      .findOne({ organizationId: invitation.organizationId, userId })
      .lean<MembershipRecord>();
    if (!membership) {
      const created = await this.memberships.create({
        organizationId: invitation.organizationId,
        userId,
        role: invitation.role,
      });
      membership = created.toObject<MembershipRecord>();
      try {
        // Seats are reserved when inviting, but only joining fills one: concurrent accepts and
        // revived invitations must not take the workspace past its plan.
        await this.entitlements.assertWithinMemberLimit(invitation.organizationId);
      } catch (error) {
        await this.memberships.deleteOne({ _id: membership._id });
        throw error;
      }
      await this.activity.record({
        organizationId: invitation.organizationId,
        type: 'member.joined',
        actor: { id: auth.user.id, name: auth.user.name },
        summary: `${auth.user.name} joined as ${ROLE_LABELS[invitation.role]}`,
        entity: { type: 'member', id: membership._id },
      });
    }
    await this.invitations.updateOne(
      { _id: invitation._id, status: 'pending' },
      { $set: { status: 'accepted', acceptedAt: this.clock.now(), acceptedBy: userId } },
    );
    return {
      organizationId: organization._id.toHexString(),
      organizationName: organization.name,
      organizationSlug: organization.slug,
      role: membership.role,
    };
  }

  /**
   * A pending, unexpired invitation whose inviter may still grant its role:
   * an invitation stops working when its sender leaves, is removed or demoted.
   */
  private async findLive(token: string): Promise<InvitationRecord> {
    if (!token || token.length > 128) throw this.invalidInvitation();
    const invitation = await this.invitations
      .findOne({
        tokenHash: this.crypto.hashToken(token),
        status: 'pending',
        expiresAt: { $gt: this.clock.now() },
      })
      .lean<InvitationRecord>();
    if (!invitation) throw this.invalidInvitation();
    const inviter = await this.memberships
      .findOne({ organizationId: invitation.organizationId, userId: invitation.invitedBy })
      .lean<MembershipRecord>();
    if (
      !inviter ||
      !hasPermission(inviter.role, 'members:manage') ||
      !canAssignRole(inviter.role, invitation.role)
    ) {
      throw this.invalidInvitation();
    }
    return invitation;
  }

  private async sendInvitation(
    tenant: TenantContext,
    invitation: InvitationRecord,
    token: string,
  ): Promise<void> {
    const organization = await this.organizations
      .findById(tenant.organizationObjectId)
      .lean<OrganizationRecord>();
    const url = new URL(
      `/invite/${encodeURIComponent(token)}`,
      this.config.get('APP_URL'),
    ).toString();
    await this.mail.send(
      mailTemplates.invitation(
        invitation.email,
        tenant.userName,
        organization?.name ?? 'a workspace',
        invitation.role,
        url,
      ),
    );
  }

  private expiry(): Date {
    return new Date(this.clock.now().getTime() + INVITATION_TTL_DAYS * DAY_MS);
  }

  private roleAboveOwn(): AppException {
    return AppException.forbidden('You cannot invite someone with a role above your own.');
  }

  private invalidInvitation(): AppException {
    return new AppException(
      HttpStatus.NOT_FOUND,
      'token_invalid',
      'This invitation is invalid or has expired. Ask for a new one.',
    );
  }

  private async toDtos(invitations: InvitationRecord[]): Promise<InvitationDto[]> {
    const inviters = await this.users.findManyByIds([
      ...new Set(invitations.map((i) => i.invitedBy.toHexString())),
    ]);
    const names = new Map(inviters.map((u) => [u._id.toHexString(), u.name]));
    const now = this.clock.now();
    return invitations.map((invitation) => ({
      id: invitation._id.toHexString(),
      email: invitation.email,
      role: invitation.role,
      status:
        invitation.status === 'pending' && invitation.expiresAt <= now
          ? 'expired'
          : invitation.status,
      invitedBy: {
        id: invitation.invitedBy.toHexString(),
        name: names.get(invitation.invitedBy.toHexString()) ?? 'Former member',
      },
      createdAt: invitation.createdAt.toISOString(),
      expiresAt: invitation.expiresAt.toISOString(),
    }));
  }
}
