import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ErrorResponseDto } from '../common/dto/error-response.dto.js';
import { config } from './env.config.js';

export function setupSwagger(app: INestApplication): void {
  const options = new DocumentBuilder()
    .setTitle('Shodesh Medicine Shop API')
    .setDescription('Pharmacy Management REST API Documentation')
    .setVersion('1.0')
    .addServer('https://shodesh-medicine-shop.onrender.com', 'Production')
    .addServer(`http://localhost:${config.app.port}`, 'Localhost')
    .addBearerAuth()
    .addCookieAuth('accessToken', {
      type: 'apiKey',
      in: 'cookie',
      name: 'accessToken',
      description: 'Session cookie authentication',
    })
    .build();

  const document = SwaggerModule.createDocument(app, options, {
    extraModels: [ErrorResponseDto],
  });

  // Add global error responses that apply to ALL endpoints
  const errorSchema = {
    $ref: '#/components/schemas/ErrorResponseDto',
  };

  for (const path of Object.values(document.paths ?? {})) {
    for (const method of Object.values(path ?? {})) {
      if (
        typeof method === 'object' &&
        method !== null &&
        'responses' in method
      ) {
        const operation = method as Record<string, unknown>;
        const responses = operation.responses as Record<string, unknown>;

        if (!responses['400']) {
          responses['400'] = {
            description: 'Bad Request - validation failed',
            content: { 'application/json': { schema: errorSchema } },
          };
        }

        if (!responses['429']) {
          responses['429'] = {
            description: 'Too Many Requests - rate limit exceeded',
            content: { 'application/json': { schema: errorSchema } },
          };
        }

        if (!responses['500']) {
          responses['500'] = {
            description: 'Internal Server Error',
            content: { 'application/json': { schema: errorSchema } },
          };
        }
      }
    }
  }

  SwaggerModule.setup('docs', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
      docExpansion: 'none',
      filter: true,
      tagsSorter: 'alpha',
      operationsSorter: 'alpha',
    },
  });
}
