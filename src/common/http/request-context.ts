import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role } from '@stayledger/contracts';
import type { Request } from 'express';
import type { Types } from 'mongoose';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  isPlatformAdmin: boolean;
}

/** Attached by the session guard to every authenticated request. */
export interface AuthContext {
  user: AuthenticatedUser;
  sessionId: string;
}

/**
 * Attached by the tenant guard to every organization-scoped request. Services
 * must scope every query with `organizationObjectId`.
 */
export interface TenantContext {
  organizationId: string;
  organizationObjectId: Types.ObjectId;
  userId: string;
  userName: string;
  membershipId: string;
  role: Role;
}

export type AppRequest = Request & {
  id?: string;
  auth?: AuthContext;
  tenant?: TenantContext;
};

export const IS_PUBLIC = 'stayledger:public';

/** Opts a route out of the global session requirement. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** The authenticated user and session. Only valid on non-public routes. */
export const CurrentAuth = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthContext => {
    const request = ctx.switchToHttp().getRequest<AppRequest>();
    if (!request.auth)
      throw new Error('CurrentAuth used on a route without an authenticated session');
    return request.auth;
  },
);

/** The resolved tenant. Only valid on routes guarded by `@OrgScoped()`. */
export const Tenant = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): TenantContext => {
    const request = ctx.switchToHttp().getRequest<AppRequest>();
    if (!request.tenant) throw new Error('Tenant used on a route without @OrgScoped()');
    return request.tenant;
  },
);
