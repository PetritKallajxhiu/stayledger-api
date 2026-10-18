import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { UsersModule } from '../users/users.module.js';
import { AccountController } from './account.controller.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AuthToken, AuthTokenSchema } from './auth-token.schema.js';
import { AuthTokensService } from './auth-tokens.service.js';
import { PasswordService } from './password.service.js';
import { SessionAuthGuard } from './session-auth.guard.js';
import { Session, SessionSchema } from './session.schema.js';
import { SessionsService } from './sessions.service.js';
import { SignInAttempt, SignInAttemptSchema } from './sign-in-attempt.schema.js';
import { SignInAttemptsService } from './sign-in-attempts.service.js';

@Module({
  imports: [
    UsersModule,
    MongooseModule.forFeature([
      { name: Session.name, schema: SessionSchema },
      { name: AuthToken.name, schema: AuthTokenSchema },
      { name: SignInAttempt.name, schema: SignInAttemptSchema },
    ]),
  ],
  controllers: [AuthController, AccountController],
  providers: [
    AuthService,
    AuthTokensService,
    PasswordService,
    SessionsService,
    SignInAttemptsService,
    { provide: APP_GUARD, useClass: SessionAuthGuard },
  ],
  exports: [SessionsService, PasswordService],
})
export class AuthModule {}
