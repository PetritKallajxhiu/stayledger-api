import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { SESSION_COOKIE } from '@stayledger/contracts';
import { AppModule } from './app.module.js';
import { configureApp } from './bootstrap/configure-app.js';
import { AppConfig } from './config/app-config.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  configureApp(app);
  const config = app.get(AppConfig);

  if (config.get('SWAGGER_ENABLED')) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Stayledger API')
        .setDescription(
          'REST API for the Stayledger web app. Authentication uses an httpOnly session cookie; ' +
            'state-changing requests must echo the XSRF-TOKEN cookie in the X-XSRF-TOKEN header.',
        )
        .setVersion('1')
        .addCookieAuth(SESSION_COOKIE)
        .build(),
    );
    SwaggerModule.setup('api/docs', app, document, { jsonDocumentUrl: 'api/docs/openapi.json' });
  }

  await app.listen(config.get('PORT'));
}

await bootstrap();
