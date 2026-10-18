import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AcceptedResponse, AuthSession } from '@stayledger/contracts';
import type { Request, Response } from 'express';
import { type AuthContext, CurrentAuth, Public } from '../common/http/request-context.js';
import { AppConfig } from '../config/app-config.js';
import { AuthService, type SignedIn } from './auth.service.js';
import { clearSessionCookie, setSessionCookie } from './cookies.js';
import { EmailDto, ResetPasswordDto, SignInDto, SignUpDto, VerifyEmailDto } from './dto.js';
import { SessionsService } from './sessions.service.js';

const STRICT = { default: { limit: 10, ttl: 60_000 } };
const VERY_STRICT = { default: { limit: 5, ttl: 60_000 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
    private readonly config: AppConfig,
  ) {}

  /** Creates an account and emails a verification link. The response never reveals whether the email was already registered. */
  @Public()
  @Throttle(VERY_STRICT)
  @Post('sign-up')
  @HttpCode(HttpStatus.ACCEPTED)
  signUp(@Body() dto: SignUpDto): Promise<AcceptedResponse> {
    return this.auth.signUp(dto);
  }

  /**
   * Confirms the email address with the emailed link and the password chosen
   * at sign-up, and signs the user in. A wrong password is a 422 on `password`
   * and leaves the link usable.
   */
  @Public()
  @Throttle(STRICT)
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  async verifyEmail(
    @Body() dto: VerifyEmailDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    return this.establish(
      await this.auth.verifyEmail(dto.token, dto.password, req.get('user-agent')),
      res,
    );
  }

  @Public()
  @Throttle(VERY_STRICT)
  @Post('resend-verification')
  @HttpCode(HttpStatus.ACCEPTED)
  resendVerification(@Body() dto: EmailDto): Promise<AcceptedResponse> {
    return this.auth.resendVerification(dto.email);
  }

  @Public()
  @Throttle(STRICT)
  @Post('sign-in')
  @HttpCode(HttpStatus.OK)
  async signIn(
    @Body() dto: SignInDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    return this.establish(await this.auth.signIn(dto, req.get('user-agent')), res);
  }

  @ApiCookieAuth()
  @Post('sign-out')
  @HttpCode(HttpStatus.NO_CONTENT)
  async signOut(
    @CurrentAuth() auth: AuthContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.signOut(auth.sessionId);
    clearSessionCookie(res, { secure: this.config.get('COOKIE_SECURE') });
  }

  /** The signed-in user and their workspaces. 401 when signed out. */
  @ApiCookieAuth()
  @Get('session')
  session(@CurrentAuth() auth: AuthContext): Promise<AuthSession> {
    return this.auth.describeSession(auth.user.id);
  }

  @Public()
  @Throttle(VERY_STRICT)
  @Post('forgot-password')
  @HttpCode(HttpStatus.ACCEPTED)
  forgotPassword(@Body() dto: EmailDto): Promise<AcceptedResponse> {
    return this.auth.forgotPassword(dto.email);
  }

  /** Sets a new password from an emailed link and signs out every session. */
  @Public()
  @Throttle(STRICT)
  @Post('reset-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  resetPassword(@Body() dto: ResetPasswordDto): Promise<void> {
    return this.auth.resetPassword(dto);
  }

  private establish(signedIn: SignedIn, res: Response): AuthSession {
    setSessionCookie(res, signedIn.issued.token, this.sessions.ttlMs, {
      secure: this.config.get('COOKIE_SECURE'),
    });
    return signedIn.session;
  }
}
