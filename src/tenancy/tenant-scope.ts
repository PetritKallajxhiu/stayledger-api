import type { Types } from 'mongoose';
import type { TenantContext } from '../common/http/request-context.js';

/**
 * Builds a query filter that is always scoped to the tenant. Use it for every
 * read and write of tenant-owned documents:
 *
 *   this.properties.findOne(scoped(tenant, { _id: id }))
 */
export function scoped<const T extends object>(
  tenant: Pick<TenantContext, 'organizationObjectId'> | { organizationObjectId: Types.ObjectId },
  filter: T = {} as T,
): T & { organizationId: Types.ObjectId } {
  return { ...filter, organizationId: tenant.organizationObjectId };
}
