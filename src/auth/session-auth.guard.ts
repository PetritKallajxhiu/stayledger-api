import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SESSION_COOKIE } from '@stayledger/contracts';
import type { Response } from 'express';
import { AppException } from '../common/http/app-exception.js';
import { type AppRequest, IS_PUBLIC } from '../common/http/request-context.js';
import { AppConfig } from '../config/app-config.js';
import { toAuthenticatedUser, UsersService } from '../users/users.service.js';
import { clearSessionCookie } from './cookies.js';
import { SessionsService } from './sessions.service.js';

/**
 * Global guard: every route requires a valid session unless marked `@Public()`.
 * Deny by default means a new endpoint cannot be exposed by forgetting a decorator.
 */
@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
    private readonly users: UsersService,
    private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AppRequest>();
    const token: unknown = request.cookies?.[SESSION_COOKIE];
    if (typeof token !== 'string' || !token) throw AppException.unauthenticated();

    const session = await this.sessions.validate(token);
    const user = session ? await this.users.findById(session.userId.toHexString()) : null;
    if (!session || !user) {
      clearSessionCookie(context.switchToHttp().getResponse<Response>(), {
        secure: this.config.get('COOKIE_SECURE'),
      });
      throw AppException.unauthenticated('Your session has ended. Sign in again.');
    }

    request.auth = { user: toAuthenticatedUser(user), sessionId: session._id.toHexString() };
    return true;
  }
}
