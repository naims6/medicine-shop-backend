import { UserResponseDto } from '../../../common/dto/user-response.dto.js';

/** Response for POST /auth/login and POST /auth/refresh */
export class LoginResponseDto {
  user!: UserResponseDto;

  /** @example eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9... */
  accessToken!: string;
}

/** Response for GET /auth/me and GET /auth/profile */
export class MeResponseDto {
  user!: UserResponseDto;
}

/** Response for POST /auth/logout */
export class LogoutResponseDto {
  /** @example true */
  success!: boolean;

  /** @example Logged out successfully */
  message!: string;
}
