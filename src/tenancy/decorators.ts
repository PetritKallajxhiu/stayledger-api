import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiNotFoundResponse, ApiParam } from '@nestjs/swagger';
import type { Permission } from '@stayledger/contracts';
import { REQUIRED_PERMISSIONS, TenantGuard } from './tenant.guard.js';

/**
 * Marks a controller (or handler) as organization-scoped. Its route must
 * contain `:orgId`. Use together with `@RequirePermission()` on each handler.
 */
export function OrgScoped() {
  return applyDecorators(
    UseGuards(TenantGuard),
    ApiCookieAuth(),
    ApiParam({ name: 'orgId', description: 'Organization id' }),
    ApiNotFoundResponse({
      description: 'Not a member of this organization, or it does not exist.',
    }),
  );
}

/** Permissions the member's role must grant. Evaluated by {@link TenantGuard}. */
export const RequirePermission = (...permissions: Permission[]) =>
  SetMetadata(REQUIRED_PERMISSIONS, permissions);
