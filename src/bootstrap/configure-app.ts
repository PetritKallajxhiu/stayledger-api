import { VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { ProblemDetailsFilter } from '../common/http/problem-details.filter.js';
import { createValidationPipe } from '../common/http/validation.js';
import { AppConfig } from '../config/app-config.js';
import { csrfMiddleware } from '../security/csrf.middleware.js';

/**
 * HTTP pipeline shared by the server entry point and the end-to-end tests, so
 * tests exercise exactly the production configuration.
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get(AppConfig);

  app.useLogger(app.get(Logger));
  app.set('trust proxy', config.get('TRUST_PROXY_HOPS'));
  app.disable('x-powered-by');
  app.useBodyParser('json', { limit: '256kb' });

  // The API serves JSON and calendar files only, so its CSP blocks everything.
  // The interactive API docs (non-production only) need scripts and styles.
  const strictHeaders = helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'same-site' },
  });
  const docsHeaders = helmet({ contentSecurityPolicy: false });
  app.use((req: Request, res: Response, next: NextFunction) =>
    (req.path.startsWith('/api/docs') ? docsHeaders : strictHeaders)(req, res, next),
  );
  app.use(cookieParser());
  app.use(csrfMiddleware({ secure: config.get('COOKIE_SECURE') }));

  const origins = config.get('CORS_ORIGINS');
  if (origins.length) {
    app.enableCors({
      origin: origins,
      credentials: true,
      allowedHeaders: ['Content-Type', 'X-XSRF-TOKEN', 'X-Request-Id'],
    });
  }

  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new ProblemDetailsFilter());
  app.enableShutdownHooks();
}
