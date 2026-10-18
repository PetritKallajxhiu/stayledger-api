import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AlertsModule } from './alerts/alerts.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ChannelsModule } from './channels/channels.module.js';
import { CommonModule } from './common/common.module.js';
import { ComplianceModule } from './compliance/compliance.module.js';
import { AppConfig } from './config/app-config.js';
import { validateEnv } from './config/env.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { DemoModule } from './demo/demo.module.js';
import { HealthController } from './health/health.controller.js';
import { loggerConfig } from './logging/logger.config.js';
import { MailModule } from './mail/mail.module.js';
import { OrganizationsModule } from './organizations/organizations.module.js';
import { PropertiesModule } from './properties/properties.module.js';
import { ReservationsModule } from './reservations/reservations.module.js';
import { TenancyModule } from './tenancy/tenancy.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    CommonModule,
    LoggerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) =>
        loggerConfig({
          LOG_LEVEL: config.get('LOG_LEVEL'),
          LOG_PRETTY: config.get('LOG_PRETTY'),
          NODE_ENV: config.get('NODE_ENV'),
        }),
    }),
    MongooseModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        uri: config.get('MONGODB_URI'),
        // Production applies index changes deliberately with `pnpm db:sync-indexes`.
        autoIndex: !config.isProduction,
        serverSelectionTimeoutMS: 10_000,
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        throttlers: [{ name: 'default', ttl: 60_000, limit: 300 }],
        skipIf: () => !config.get('RATE_LIMIT_ENABLED'),
      }),
    }),
    ScheduleModule.forRoot(),
    MailModule,
    TenancyModule,
    AlertsModule,
    UsersModule,
    AuthModule,
    OrganizationsModule,
    PropertiesModule,
    ChannelsModule,
    ReservationsModule,
    ComplianceModule,
    DashboardModule,
    DemoModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
