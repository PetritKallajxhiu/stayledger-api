import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { AcceptedResponse, AuthSession } from '@stayledger/contracts';
import { AppException } from '../common/http/app-exception.js';
import { Clock } from '../common/time/clock.js';
import { AppConfig } from '../config/app-config.js';
import { MailService } from '../mail/mail.service.js';
import { mailTemplates } from '../mail/templates.js';
import { MembershipDirectory } from '../tenancy/membership-directory.js';
import type { UserRecord } from '../users/user.schema.js';
import { toSessionUser, UsersService } from '../users/users.service.js';
import { AuthTokensService } from './auth-tokens.service.js';
import type { ChangePasswordDto, ResetPasswordDto, SignInDto, SignUpDto } from './dto.js';
import { PasswordService } from './password.service.js';
import { type IssuedSession, SessionsService } from './sessions.service.js';
import { SignInAttemptsService } from './sign-in-attempts.service.js';

const CHECK_INBOX: AcceptedResponse = {
  message:
    'Check your inbox. If the address can be used, we have sent you an email with the next step.',
};

const WRONG_SIGN_UP_PASSWORD =
  'That is not the password you chose when you signed up. If you do not remember it, reset your password instead.';

export interface SignedIn {
  issued: IssuedSession;
  session: AuthSession;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionsService,
    private readonly tokens: AuthTokensService,
    private readonly attempts: SignInAttemptsService,
    private readonly directory: MembershipDirectory,
    private readonly mail: MailService,
    private readonly config: AppConfig,
    private readonly clock: Clock,
  ) {}

  /**
   * Always answers the same way, whether or not the email is registered, so the
   * endpoint cannot be used to discover accounts. Existing users get an email
   * explaining what happened instead.
   */
  async signUp(dto: SignUpDto): Promise<AcceptedResponse> {
    this.assertStrongPassword(dto.password, dto);
    // Hash before the existence check so both paths cost the same time.
    const passwordHash = await this.passwords.hash(dto.password);
    const existing = await this.users.findByEmail(dto.email);

    if (existing) {
      if (existing.emailVerifiedAt) {
        await this.mail.send(
          mailTemplates.accountExists(
            existing.email,
            existing.name,
            this.appLink('/signin'),
            this.appLink('/forgot-password'),
          ),
        );
      } else {
        // Until the address is verified the latest sign-up wins: it replaces the name and
        // password of earlier ones (which may have been someone else's) and their links stop
        // working, so a password chosen without access to the inbox cannot survive verification.
        const replaced = await this.users.replaceUnverifiedSignUp(existing._id.toHexString(), {
          name: dto.name,
          passwordHash,
        });
        if (replaced) await this.sendVerification(replaced);
      }
      return CHECK_INBOX;
    }

    const user = await this.users.create({ email: dto.email, name: dto.name, passwordHash });
    await this.sendVerification(user);
    return CHECK_INBOX;
  }

  /**
   * Confirms the address with the emailed link *and* the password chosen at
   * sign-up, so following a link alone (say, one sent for someone else's
   * sign-up of this address) cannot activate a password. The password is
   * checked against the address's attempt limit; a wrong one leaves the link
   * usable. The account takes the name and password of the sign-up whose
   * link was followed, and verifying ends any sessions and lifts any sign-in
   * lock left from before the address was proven. Once the address is
   * verified, a valid link and the account's current password just sign in.
   */
  async verifyEmail(
    token: string,
    password: string,
    userAgent: string | undefined,
  ): Promise<SignedIn> {
    const pending = await this.tokens.find(token, 'verify_email');
    const user = pending ? await this.users.findById(pending.userId.toHexString()) : null;
    if (!pending || !user) throw this.invalidToken();
    const expectedHash = user.emailVerifiedAt
      ? user.passwordHash
      : (pending.signUp?.passwordHash ?? user.passwordHash);

    if (!(await this.attempts.reserve(user.email))) throw this.accountLocked();
    if (!(await this.passwords.verify(expectedHash, password))) {
      // The reserved check stays counted as a failure; the token is not used up.
      throw AppException.validation([{ field: 'password', message: WRONG_SIGN_UP_PASSWORD }]);
    }

    // Only one request can use the link, however many checked the password at the same time.
    const used = await this.tokens.consume(token, 'verify_email');
    if (!used) throw this.invalidToken();
    const userId = user._id.toHexString();
    // Confirm exactly the password just checked: links issued before tokens carried their
    // sign-up use the account's password as read above, even if a sign-up replaced it since.
    const verified = await this.users.markEmailVerified(
      userId,
      this.clock.now(),
      used.signUp ?? { name: user.name, passwordHash: expectedHash },
    );
    if (verified) await this.sessions.revokeAllForUser(userId);
    await this.attempts.clear(user.email);
    return this.startSession(userId, userAgent);
  }

  async resendVerification(email: string): Promise<AcceptedResponse> {
    const user = await this.users.findByEmail(email);
    if (user && !user.emailVerifiedAt) await this.sendVerification(user);
    return CHECK_INBOX;
  }

  /**
   * Every password check is reserved against the address's attempt limit
   * before it runs, for unknown addresses too, and counts as failed unless the
   * password is correct, so concurrent guesses cannot exceed the limit and a
   * lock looks the same whether or not the account exists.
   */
  async signIn(dto: SignInDto, userAgent: string | undefined): Promise<SignedIn> {
    if (!(await this.attempts.reserve(dto.email))) throw this.accountLocked();
    const user = await this.users.findByEmail(dto.email);
    if (!user) {
      await this.passwords.verifyAgainstDummy(dto.password);
      throw this.invalidCredentials();
    }

    if (!(await this.passwords.verify(user.passwordHash, dto.password))) {
      throw this.invalidCredentials();
    }
    await this.attempts.clear(user.email);

    if (!user.emailVerifiedAt) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'email_not_verified',
        'Confirm your email address first. We can send you a new link.',
      );
    }

    await this.users.recordSuccessfulSignIn(user._id.toHexString(), this.clock.now());
    return this.startSession(user._id.toHexString(), userAgent);
  }

  async signOut(sessionId: string): Promise<void> {
    await this.sessions.revoke(sessionId);
  }

  async forgotPassword(email: string): Promise<AcceptedResponse> {
    const user = await this.users.findByEmail(email);
    if (user) {
      const token = await this.tokens.issue(user._id.toHexString(), 'reset_password');
      await this.mail.send(
        mailTemplates.resetPassword(
          user.email,
          user.name,
          this.appLink(`/reset-password?token=${encodeURIComponent(token)}`),
        ),
      );
    }
    return CHECK_INBOX;
  }

  /**
   * Sets a new password, proves inbox ownership (marks the email verified) and
   * signs the user out everywhere.
   */
  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const pending = await this.tokens.find(dto.token, 'reset_password');
    const user = pending ? await this.users.findById(pending.userId.toHexString()) : null;
    if (!user) throw this.invalidToken();
    this.assertStrongPassword(dto.password, user);

    const passwordHash = await this.passwords.hash(dto.password);
    const used = await this.tokens.consume(dto.token, 'reset_password');
    const userId = used?.userId.toHexString();
    if (userId !== user._id.toHexString()) throw this.invalidToken();

    await this.users.resetPassword(userId, passwordHash, this.clock.now());
    // The address is now confirmed with this password; links from earlier sign-ups are moot.
    await this.tokens.discardPending(userId, 'verify_email');
    await this.sessions.revokeAllForUser(userId);
    await this.attempts.clear(user.email);
  }

  /**
   * Checks the current password against the same attempt limit as sign-in, so
   * a session cannot be used to guess it. Reaching the limit locks the account
   * and ends the calling session.
   */
  async changePassword(userId: string, sessionId: string, dto: ChangePasswordDto): Promise<void> {
    const user = await this.users.findById(userId);
    if (!user) throw AppException.unauthenticated();
    const check = await this.attempts.reserve(user.email);
    if (!check) throw this.accountLocked();
    if (!(await this.passwords.verify(user.passwordHash, dto.currentPassword))) {
      // The guess that locks the account also ends this session: whoever holds it must sign in again.
      if (check.locks) await this.sessions.revoke(sessionId);
      throw AppException.validation([
        { field: 'currentPassword', message: 'Your current password is incorrect.' },
      ]);
    }
    await this.attempts.clear(user.email);
    this.assertStrongPassword(dto.newPassword, user, 'newPassword');
    await this.users.setPassword(
      userId,
      await this.passwords.hash(dto.newPassword),
      this.clock.now(),
    );
    await this.sessions.revokeAllForUser(userId, sessionId);
  }

  async describeSession(userId: string): Promise<AuthSession> {
    const user = await this.users.findById(userId);
    if (!user) throw AppException.unauthenticated();
    return { user: toSessionUser(user), memberships: await this.directory.listForUser(userId) };
  }

  private async startSession(userId: string, userAgent: string | undefined): Promise<SignedIn> {
    const issued = await this.sessions.issue(userId, userAgent);
    return { issued, session: await this.describeSession(userId) };
  }

  /** Emails a link that confirms the address together with the user's current name and password. */
  private async sendVerification(user: UserRecord): Promise<void> {
    const token = await this.tokens.issue(user._id.toHexString(), 'verify_email', {
      name: user.name,
      passwordHash: user.passwordHash,
    });
    await this.mail.send(
      mailTemplates.verifyEmail(
        user.email,
        user.name,
        this.appLink(`/verify-email?token=${encodeURIComponent(token)}`),
      ),
    );
    this.logger.log({ userId: user._id.toHexString() }, 'Verification email issued');
  }

  private assertStrongPassword(
    password: string,
    context: { email: string; name: string },
    field = 'password',
  ): void {
    const weakness = this.passwords.weakness(password, context);
    if (weakness) throw AppException.validation([{ field, message: weakness }]);
  }

  private appLink(path: string): string {
    return new URL(path, this.config.get('APP_URL')).toString();
  }

  private accountLocked(): AppException {
    return new AppException(
      HttpStatus.TOO_MANY_REQUESTS,
      'account_locked',
      'Too many failed attempts. Try again in 15 minutes or reset your password.',
    );
  }

  private invalidCredentials(): AppException {
    return new AppException(
      HttpStatus.UNAUTHORIZED,
      'invalid_credentials',
      'Incorrect email or password.',
    );
  }

  private invalidToken(): AppException {
    return new AppException(
      HttpStatus.BAD_REQUEST,
      'token_invalid',
      'This link is invalid or has expired. Request a new one.',
    );
  }
}
