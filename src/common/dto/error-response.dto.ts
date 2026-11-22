/**
 * Standard error response schema that matches HttpExceptionFilter output.
 * Used by Swagger to document error responses (400, 401, 403, 429, 500).
 */
export class ErrorResponseDto {
  /** @example false */
  success!: boolean;

  /** @example 401 */
  statusCode!: number;

  /** @example Authentication token is missing */
  message!: string;

  /** @example 2026-11-22T18:45:00.000Z */
  timestamp!: string;

  /** @example /api/v1/users */
  path!: string;

  errors?: string[];
}
