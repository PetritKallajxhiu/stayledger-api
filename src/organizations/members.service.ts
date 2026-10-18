import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  canAssignRole,
  hasPermission,
  type Member,
  ROLE_LABELS,
  ROLE_RANK,
  type Role,
} from '@stayledger/contracts';
import type { Model } from 'mongoose';
import { ActivityService } from '../activity/activity.service.js';
import { AppException } from '../common/http/app-exception.js';
import type { TenantContext } from '../common/http/request-context.js';
import { toObjectId } from '../common/mongo/object-id.js';
import { scoped } from '../tenancy/tenant-scope.js';
import type { UserRecord } from '../users/user.schema.js';
import { UsersService } from '../users/users.service.js';
import { InvitationsService } from './invitations.service.js';
import { Membership, type MembershipRecord } from './schemas/membership.schema.js';

@Injectable()
export class MembersService {
  constructor(
    @InjectModel(Membership.name) private readonly memberships: Model<Membership>,
    private readonly users: UsersService,
    private readonly invitations: InvitationsService,
    private readonly activity: ActivityService,
  ) {}

  async list(tenant: TenantContext): Promise<Member[]> {
    const memberships = await this.memberships
      .find(scoped(tenant))
      .sort({ createdAt: 1 })
      .lean<MembershipRecord[]>();
    const users = await this.users.findManyByIds(memberships.map((m) => m.userId.toHexString()));
    const byId = new Map(users.map((u) => [u._id.toHexString(), u]));
    return memberships.flatMap((membership) => {
      const user = byId.get(membership.userId.toHexString());
      return user ? [toMember(membership, user, tenant.userId)] : [];
    });
  }

  /**
   * Changes a member's role. Members can only grant roles up to their own rank
   * and cannot change someone ranked above them; the last owner stays an owner.
   * Invitations the member sent that the new role could not send are revoked.
   */
  async updateRole(tenant: TenantContext, memberId: string, role: Role): Promise<Member> {
    const target = await this.find(tenant, memberId);
    this.assertCanManage(tenant, target);
    if (!canAssignRole(tenant.role, role))
      throw AppException.forbidden('You cannot grant a role above your own.');
    if (target.role === 'owner' && role !== 'owner') await this.assertNotLastOwner(tenant);

    const updated = await this.memberships
      .findOneAndUpdate(
        scoped(tenant, { _id: target._id }),
        { $set: { role } },
        { returnDocument: 'after' },
      )
      .lean<MembershipRecord>();
    if (!updated) throw AppException.notFound('Member');
    if (target.role === 'owner' && role !== 'owner' && (await this.ownerCount(tenant)) === 0) {
      // Two owners demoted each other at the same time; undo this change.
      await this.memberships.updateOne(scoped(tenant, { _id: target._id }), {
        $set: { role: 'owner' },
      });
      throw AppException.conflict(
        'A workspace needs at least one owner. Make someone else an owner first.',
        'last_owner',
      );
    }
    await this.invitations.revokeSentBy(tenant, updated.userId, role);
    const user = await this.requireUser(updated);
    await this.activity.byMember(tenant, {
      type: 'member.role_changed',
      summary: `${user.name} is now ${ROLE_LABELS[role]}`,
      entity: { type: 'member', id: updated._id },
    });
    return toMember(updated, user, tenant.userId);
  }

  /**
   * Removes a member. Anyone may remove themselves (leave); removing others
   * needs `members:manage`. Invitations the member sent are revoked with them.
   */
  async remove(tenant: TenantContext, memberId: string): Promise<void> {
    const target = await this.find(tenant, memberId);
    const isSelf = target.userId.toHexString() === tenant.userId;
    if (!isSelf) this.assertCanManage(tenant, target);
    if (target.role === 'owner') await this.assertNotLastOwner(tenant);

    await this.memberships.deleteOne(scoped(tenant, { _id: target._id }));
    if (target.role === 'owner' && (await this.ownerCount(tenant)) === 0) {
      // Concurrent removals left no owner; restore this membership.
      await this.memberships.create({
        _id: target._id,
        organizationId: target.organizationId,
        userId: target.userId,
        role: 'owner',
      });
      throw AppException.conflict(
        'A workspace needs at least one owner. Make someone else an owner first.',
        'last_owner',
      );
    }
    await this.invitations.revokeSentBy(tenant, target.userId, null);
    const user = await this.users.findById(target.userId.toHexString());
    await this.activity.byMember(tenant, {
      type: 'member.removed',
      summary: isSelf
        ? `${tenant.userName} left the workspace`
        : `${user?.name ?? 'A member'} was removed`,
      entity: { type: 'member', id: target._id },
    });
  }

  private assertCanManage(tenant: TenantContext, target: MembershipRecord): void {
    if (!hasPermission(tenant.role, 'members:manage')) throw AppException.forbidden();
    if (ROLE_RANK[target.role] > ROLE_RANK[tenant.role]) {
      throw AppException.forbidden('You cannot change a member with a higher role than yours.');
    }
  }

  private ownerCount(tenant: TenantContext): Promise<number> {
    return this.memberships.countDocuments(scoped(tenant, { role: 'owner' }));
  }

  private async assertNotLastOwner(tenant: TenantContext): Promise<void> {
    if ((await this.ownerCount(tenant)) <= 1) {
      throw AppException.conflict(
        'A workspace needs at least one owner. Make someone else an owner first.',
        'last_owner',
      );
    }
  }

  private async find(tenant: TenantContext, memberId: string): Promise<MembershipRecord> {
    const membership = await this.memberships
      .findOne(scoped(tenant, { _id: toObjectId(memberId) }))
      .lean<MembershipRecord>();
    if (!membership) throw AppException.notFound('Member');
    return membership;
  }

  private async requireUser(membership: MembershipRecord): Promise<UserRecord> {
    const user = await this.users.findById(membership.userId.toHexString());
    if (!user) throw AppException.notFound('Member');
    return user;
  }
}

function toMember(membership: MembershipRecord, user: UserRecord, currentUserId: string): Member {
  return {
    id: membership._id.toHexString(),
    userId: user._id.toHexString(),
    name: user.name,
    email: user.email,
    role: membership.role,
    emailVerified: user.emailVerifiedAt !== null,
    joinedAt: membership.createdAt.toISOString(),
    isCurrentUser: user._id.toHexString() === currentUserId,
  };
}
