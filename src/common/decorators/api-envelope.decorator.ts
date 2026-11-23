import { applyDecorators, HttpStatus, Type } from '@nestjs/common';
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger';
import { PaginationMetaDto } from '../dto/pagination-meta.dto.js';

/**
 * Documents a successful response wrapped in the standard API envelope:
 * { success: true, statusCode: number, data: T }
 *
 * @param model - The DTO class describing the `data` field.
 * @param statusCode - HTTP status code (defaults to 200).
 *
 * @example
 * @ApiEnvelope(LoginResponseDto)
 *
 * @example
 * @ApiEnvelope(UserResponseDto, HttpStatus.CREATED)
 */
export function ApiEnvelope<T extends Type<unknown>>(
  model: T,
  statusCode: HttpStatus = HttpStatus.OK,
) {
  return applyDecorators(
    ApiExtraModels(model),
    ApiResponse({
      status: statusCode,
      description: 'Successful response',
      schema: {
        properties: {
          success: { type: 'boolean', example: true },
          statusCode: { type: 'integer', example: statusCode },
          data: { $ref: getSchemaPath(model) },
        },
      },
    }),
  );
}

/**
 * Documents a successful array response wrapped in the standard API envelope:
 * { success: true, statusCode: number, data: T[] }
 */
export function ApiArrayEnvelope<T extends Type<unknown>>(
  model: T,
  statusCode: HttpStatus = HttpStatus.OK,
) {
  return applyDecorators(
    ApiExtraModels(model),
    ApiResponse({
      status: statusCode,
      description: 'Successful response',
      schema: {
        properties: {
          success: { type: 'boolean', example: true },
          statusCode: { type: 'integer', example: statusCode },
          data: {
            type: 'array',
            items: { $ref: getSchemaPath(model) },
          },
        },
      },
    }),
  );
}

/**
 * Documents a successful paginated response wrapped in the standard API envelope:
 * { success: true, statusCode: number, data: T[], meta: PaginationMetaDto }
 *
 * @param model - The DTO class describing each item in the `data` array.
 *
 * @example
 * @ApiPaginatedEnvelope(UserResponseDto)
 */
export function ApiPaginatedEnvelope<T extends Type<unknown>>(model: T) {
  return applyDecorators(
    ApiExtraModels(model, PaginationMetaDto),
    ApiResponse({
      status: HttpStatus.OK,
      description: 'Successful paginated response',
      schema: {
        properties: {
          success: { type: 'boolean', example: true },
          statusCode: { type: 'integer', example: 200 },
          data: {
            type: 'array',
            items: { $ref: getSchemaPath(model) },
          },
          meta: { $ref: getSchemaPath(PaginationMetaDto) },
        },
      },
    }),
  );
}
