import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { hasPermission, type Permission } from '@stayledger/contracts';
import { AppException } from '../common/http/app-exception.js';
import type { AppRequest } from '../common/http/request-context.js';
import { TenantResolver } from './tenant-resolver.js';

export const REQUIRED_PERMISSIONS = 'stayledger:permissions';

/**
 * Enforces tenant isolation for `/orgs/:orgId/...` routes:
 * 1. the signed-in user must be a member of `:orgId` (otherwise 404, so other
 *    tenants' ids cannot be probed);
 * 2. the member's role must grant every permission declared with
 *    `@RequirePermission()` on the handler or controller (otherwise 403).
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    private readonly resolver: TenantResolver,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AppRequest>();
    if (!request.auth) throw AppException.unauthenticated();

    const orgId = request.params['orgId'];
    const tenant =
      typeof orgId === 'string' ? await this.resolver.resolve(request.auth, orgId) : null;
    if (!tenant) throw AppException.notFound('Workspace');

    const required =
      this.reflector.getAllAndOverride<Permission[] | undefined>(REQUIRED_PERMISSIONS, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    if (!required.every((permission) => hasPermission(tenant.role, permission))) {
      throw AppException.forbidden();
    }

    request.tenant = tenant;
    return true;
  }
}
