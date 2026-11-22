import { ValidationPipe, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { TransformInterceptor } from './common/interceptors/transform.interceptor.js';
import { config } from './config/env.config.js';
import { setupSwagger } from './config/swagger.config.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Enable cookie parser
  app.use(cookieParser());

  // Enable CORS for frontend requests
  app.enableCors({
    origin: config.cors.origin,
    credentials: config.cors.credentials,
  });

  // Global prefix: /api
  app.setGlobalPrefix('api');

  // API Versioning: /api/v1/...
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  // Global validation pipe for incoming request payloads
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Global response transformer and exception filter
  app.useGlobalInterceptors(new TransformInterceptor());
  app.useGlobalFilters(new HttpExceptionFilter());

  // Setup Swagger API Documentation (disabled in production if desired, or open for staging/dev)
  if (!config.app.isProduction) {
    setupSwagger(app);
  }

  const port = config.app.port;
  await app.listen(port);
  console.log(`Backend server is running on http://localhost:${port}/api/v1`);
  if (!config.app.isProduction) {
    console.log(
      `Swagger documentation available at http://localhost:${port}/docs`,
    );
  }
}

await bootstrap();
