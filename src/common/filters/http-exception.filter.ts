import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { config } from '../../config/env.config.js';
import type { ApiErrorResponse } from '../interfaces/api-response.interface.js';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let errors: unknown = undefined;

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (
        typeof exceptionResponse === 'object' &&
        exceptionResponse !== null
      ) {
        const res = exceptionResponse as Record<string, unknown>;

        if (Array.isArray(res.message)) {
          // Class validator produces array of error strings
          message = 'Validation failed';
          errors = res.message;
        } else if (typeof res.message === 'string') {
          message = res.message;
        } else if (typeof exception.message === 'string') {
          message = exception.message;
        }

        if (res.errors) {
          errors = res.errors;
        }
      }
    } else if (exception instanceof Error) {
      this.logger.error(
        `Unexpected error at ${request.method} ${request.url}: ${exception.message}`,
        exception.stack,
      );
      // Mask unexpected errors in production to avoid leaking database/internal details
      message = config.app.isProduction
        ? 'Internal server error'
        : exception.message || 'Internal server error';
    } else {
      this.logger.error('Unknown exception caught', exception);
    }

    const errorBody: ApiErrorResponse = {
      success: false,
      statusCode,
      message,
      ...(errors !== undefined ? { errors } : {}),
      timestamp: new Date().toISOString(),
      path: request.url,
    };

    response.status(statusCode).json(errorBody);
  }
}
