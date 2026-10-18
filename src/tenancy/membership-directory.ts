import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { MembershipSummary } from '@stayledger/contracts';
import type { Model } from 'mongoose';
import { toObjectId } from '../common/mongo/object-id.js';
import { Membership, type MembershipRecord } from '../organizations/schemas/membership.schema.js';
import {
  Organization,
  type OrganizationRecord,
} from '../organizations/schemas/organization.schema.js';

/** Read model of "which workspaces can this user open", shared by auth and organizations. */
@Injectable()
export class MembershipDirectory {
  constructor(
    @InjectModel(Membership.name) private readonly memberships: Model<Membership>,
    @InjectModel(Organization.name) private readonly organizations: Model<Organization>,
  ) {}

  async listForUser(userId: string): Promise<MembershipSummary[]> {
    const memberships = await this.memberships
      .find({ userId: toObjectId(userId) })
      .sort({ createdAt: 1 })
      .lean<MembershipRecord[]>();
    if (!memberships.length) return [];
    const organizations = await this.organizations
      .find({ _id: { $in: memberships.map((m) => m.organizationId) } })
      .lean<OrganizationRecord[]>();
    const byId = new Map(organizations.map((o) => [o._id.toHexString(), o]));
    return memberships.flatMap((membership) => {
      const organization = byId.get(membership.organizationId.toHexString());
      return organization
        ? [
            {
              organizationId: organization._id.toHexString(),
              organizationName: organization.name,
              organizationSlug: organization.slug,
              role: membership.role,
            },
          ]
        : [];
    });
  }
}
