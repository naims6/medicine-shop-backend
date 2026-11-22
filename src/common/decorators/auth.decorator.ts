import { applyDecorators, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ErrorResponseDto } from '../dto/error-response.dto.js';
import { AuthGuard } from '../guards/auth.guard.js';
import { RolesGuard } from '../guards/roles.guard.js';
import { Role } from '../types/role.enum.js';
import { Roles } from './roles.decorator.js';

/**
 * Composite Auth decorator.
 * Combines authentication (AuthGuard), authorization (RolesGuard),
 * and Swagger OpenAPI documentation into a single decorator.
 *
 * @param roles Optional list of roles permitted to access this endpoint.
 *
 * @example
 * // Protected, any authenticated user:
 * @Auth()
 *
 * // Protected, only Admin role:
 * @Auth(Role.ADMIN)
 */
export function Auth(...roles: (Role | string)[]) {
  const decorators: (ClassDecorator | MethodDecorator | PropertyDecorator)[] = [
    UseGuards(AuthGuard, RolesGuard),
    ApiBearerAuth(),
    ApiUnauthorizedResponse({
      description: 'Unauthorized - invalid or missing token',
      type: ErrorResponseDto,
    }),
  ];

  if (roles.length > 0) {
    decorators.push(
      Roles(...roles),
      ApiForbiddenResponse({
        description: `Forbidden - requires one of roles: [${roles.join(', ')}]`,
        type: ErrorResponseDto,
      }),
    );
  }

  return applyDecorators(...decorators);
}
