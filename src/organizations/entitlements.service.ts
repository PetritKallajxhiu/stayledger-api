import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { PLANS, type PlanEntitlements, type PlanSummary } from '@stayledger/contracts';
import type { Connection, Model, Types } from 'mongoose';
import { AppException } from '../common/http/app-exception.js';
import { COLLECTIONS } from '../database/collections.js';
import { Membership } from './schemas/membership.schema.js';
import { Organization, type OrganizationRecord } from './schemas/organization.schema.js';

/**
 * Plan limits. This is the single place a billing provider would plug into
 * later (see docs/architecture/billing.md): it decides what an organization
 * may do, the rest of the code only asks.
 */
@Injectable()
export class EntitlementsService {
  constructor(
    @InjectModel(Organization.name) private readonly organizations: Model<Organization>,
    @InjectModel(Membership.name) private readonly memberships: Model<Membership>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  entitlementsFor(organization: Pick<OrganizationRecord, 'plan'>): PlanEntitlements {
    return PLANS[organization.plan.tier].entitlements;
  }

  async entitlements(organizationId: Types.ObjectId): Promise<PlanEntitlements> {
    const organization = await this.organizations
      .findById(organizationId)
      .lean<OrganizationRecord>();
    if (!organization) throw AppException.notFound('Workspace');
    return this.entitlementsFor(organization);
  }

  /**
   * Active, non-demo properties, counted on the properties collection without
   * depending on the properties module. Demo data never consumes plan limits.
   */
  countActiveProperties(organizationId: Types.ObjectId): Promise<number> {
    return this.connection
      .collection(COLLECTIONS.properties)
      .countDocuments({ organizationId, status: 'active', isDemo: { $ne: true } });
  }

  countMembers(organizationId: Types.ObjectId): Promise<number> {
    return this.memberships.countDocuments({ organizationId });
  }

  async summary(organization: OrganizationRecord): Promise<PlanSummary> {
    const [properties, members] = await Promise.all([
      this.countActiveProperties(organization._id),
      this.countMembers(organization._id),
    ]);
    return {
      tier: organization.plan.tier,
      name: PLANS[organization.plan.tier].name,
      trialEndsAt: organization.plan.trialEndsAt?.toISOString() ?? null,
      entitlements: this.entitlementsFor(organization),
      usage: { properties, members },
    };
  }

  /** Throws `plan_limit_reached` when one more active property would exceed the plan. */
  async assertCanAddProperty(organizationId: Types.ObjectId): Promise<void> {
    const { maxProperties } = await this.entitlements(organizationId);
    if (
      maxProperties !== null &&
      (await this.countActiveProperties(organizationId)) >= maxProperties
    ) {
      throw propertyLimitReached(maxProperties);
    }
  }

  /**
   * Throws `plan_limit_reached` when the organization has more active
   * properties than its plan allows. Checked again after a property became
   * active: requests that passed {@link assertCanAddProperty} at the same time
   * would otherwise all succeed; the caller undoes its change.
   */
  async assertWithinPropertyLimit(organizationId: Types.ObjectId): Promise<void> {
    const { maxProperties } = await this.entitlements(organizationId);
    if (
      maxProperties !== null &&
      (await this.countActiveProperties(organizationId)) > maxProperties
    ) {
      throw propertyLimitReached(maxProperties);
    }
  }

  /** Members plus pending invitations may not exceed the plan's seat limit. */
  async assertCanInvite(organizationId: Types.ObjectId, pendingInvitations: number): Promise<void> {
    const { maxMembers } = await this.entitlements(organizationId);
    if (
      maxMembers !== null &&
      (await this.countMembers(organizationId)) + pendingInvitations >= maxMembers
    ) {
      throw memberLimitReached(maxMembers);
    }
  }

  /**
   * Throws `plan_limit_reached` when the organization has more members than
   * its plan allows. Checked after a member joined, whatever the invitations
   * promised; the caller undoes the membership.
   */
  async assertWithinMemberLimit(organizationId: Types.ObjectId): Promise<void> {
    const { maxMembers } = await this.entitlements(organizationId);
    if (maxMembers !== null && (await this.countMembers(organizationId)) > maxMembers) {
      throw memberLimitReached(maxMembers);
    }
  }
}

function propertyLimitReached(maxProperties: number): AppException {
  return new AppException(
    HttpStatus.CONFLICT,
    'plan_limit_reached',
    `Your plan includes up to ${maxProperties} active ${maxProperties === 1 ? 'property' : 'properties'}. Archive one or change plan.`,
  );
}

function memberLimitReached(maxMembers: number): AppException {
  return new AppException(
    HttpStatus.CONFLICT,
    'plan_limit_reached',
    `Your plan includes up to ${maxMembers} team ${maxMembers === 1 ? 'member' : 'members'}.`,
  );
}
