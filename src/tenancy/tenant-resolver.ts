import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { isObjectIdString, toObjectId } from '../common/mongo/object-id.js';
import type { AuthContext, TenantContext } from '../common/http/request-context.js';
import { Membership } from '../organizations/schemas/membership.schema.js';

/** Resolves an organization id from the URL into a tenant context for the signed-in user. */
@Injectable()
export class TenantResolver {
  constructor(@InjectModel(Membership.name) private readonly memberships: Model<Membership>) {}

  /** Returns `null` when the user is not a member (including when the organization does not exist). */
  async resolve(auth: AuthContext, organizationId: string): Promise<TenantContext | null> {
    if (!isObjectIdString(organizationId)) return null;
    const organizationObjectId = toObjectId(organizationId);
    const membership = await this.memberships
      .findOne({ organizationId: organizationObjectId, userId: toObjectId(auth.user.id) })
      .lean();
    if (!membership) return null;
    return {
      organizationId,
      organizationObjectId,
      userId: auth.user.id,
      userName: auth.user.name,
      membershipId: membership._id.toHexString(),
      role: membership.role,
    };
  }
}
