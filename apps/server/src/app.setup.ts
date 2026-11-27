import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { isAllowedOrigin } from './common/http/origin';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { AppValidationPipe } from './common/pipes/app-validation.pipe';
import type { Env } from './config/env';

export const API_PREFIX = 'api/v1';

/**
 * Everything main.ts applies to the app, in one place so integration tests
 * boot exactly the same pipeline. Order follows the brief (§3.1).
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const logger = new Logger('Bootstrap');
  const isProduction = config.get('NODE_ENV', { infer: true }) === 'production';

  // Behind nginx or a platform load balancer, so req.ip is the client's address.
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cookieParser());
  app.useBodyParser('json', { limit: '1mb' });

  const policy = {
    exact: config.get('CORS_ORIGINS', { infer: true }),
    wildcardDomains: config.get('CORS_WILDCARD_DOMAINS', { infer: true }),
    isProduction,
  };
  app.enableCors({
    credentials: true,
    origin: (origin, callback) => {
      // No Origin: native mobile apps, the scanner, curl. Auth still applies.
      if (!origin || isAllowedOrigin(origin, policy)) return callback(null, true);
      logger.warn(`CORS refused origin ${origin}`);
      callback(null, false);
    },
  });

  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalPipes(
    new AppValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new LoggingInterceptor(), new TransformInterceptor());

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('La-Tike API')
      .setDescription('Booking and ticketing platform API')
      .setVersion('1.0')
      .addBearerAuth()
      .build(),
  );
  SwaggerModule.setup('api/docs', app, document);
}
