import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Response } from 'express';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import type {
  ApiResponse,
  PaginationMeta,
} from '../interfaces/api-response.interface.js';

interface PaginatedResponse {
  data: unknown;
  meta: PaginationMeta;
}

function isPaginated(value: unknown): value is PaginatedResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    'data' in value &&
    'meta' in value
  );
}

@Injectable()
export class TransformInterceptor implements NestInterceptor<
  unknown,
  ApiResponse<unknown>
> {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiResponse<unknown>> {
    const response = context.switchToHttp().getResponse<Response>();

    return next.handle().pipe(
      map((resData: unknown): ApiResponse<unknown> => {
        const statusCode = response.statusCode;

        if (isPaginated(resData)) {
          return {
            success: true,
            statusCode,
            data: resData.data,
            meta: resData.meta,
          };
        }

        return {
          success: true,
          statusCode,
          data: resData,
        };
      }),
    );
  }
}
