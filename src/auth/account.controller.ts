import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { SessionInfo, SessionUser } from '@stayledger/contracts';
import { AppException } from '../common/http/app-exception.js';
import { type AuthContext, CurrentAuth } from '../common/http/request-context.js';
import { ParseObjectIdPipe } from '../common/mongo/object-id.js';
import { toSessionUser, UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';
import { ChangePasswordDto, UpdateProfileDto } from './dto.js';
import { SessionsService } from './sessions.service.js';

/** The signed-in user's own profile, password and sessions. */
@ApiTags('account')
@ApiCookieAuth()
@Controller('me')
export class AccountController {
  constructor(
    private readonly users: UsersService,
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
  ) {}

  @Get()
  async me(@CurrentAuth() auth: AuthContext): Promise<SessionUser> {
    const user = await this.users.findById(auth.user.id);
    if (!user) throw AppException.unauthenticated();
    return toSessionUser(user);
  }

  @Patch()
  async updateProfile(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: UpdateProfileDto,
  ): Promise<SessionUser> {
    const user = await this.users.updateProfile(auth.user.id, dto);
    if (!user) throw AppException.unauthenticated();
    return toSessionUser(user);
  }

  /** Changes the password and signs out every other session. */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('password')
  @HttpCode(HttpStatus.NO_CONTENT)
  changePassword(@CurrentAuth() auth: AuthContext, @Body() dto: ChangePasswordDto): Promise<void> {
    return this.auth.changePassword(auth.user.id, auth.sessionId, dto);
  }

  @Get('sessions')
  listSessions(@CurrentAuth() auth: AuthContext): Promise<SessionInfo[]> {
    return this.sessions.list(auth.user.id, auth.sessionId);
  }

  @Delete('sessions/:sessionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeSession(
    @CurrentAuth() auth: AuthContext,
    @Param('sessionId', ParseObjectIdPipe) sessionId: string,
  ): Promise<void> {
    if (!(await this.sessions.revokeForUser(auth.user.id, sessionId)))
      throw AppException.notFound('Session');
  }

  @Post('sessions/revoke-others')
  @HttpCode(HttpStatus.NO_CONTENT)
  revokeOthers(@CurrentAuth() auth: AuthContext): Promise<void> {
    return this.sessions.revokeAllForUser(auth.user.id, auth.sessionId);
  }
}
