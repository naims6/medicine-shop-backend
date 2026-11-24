/** Response for PATCH /users/:id/password */
export class ChangePasswordResponseDto {
  /** @example true */
  success!: boolean;

  /** @example Password changed for user 550e8400-e29b-41d4-a716-446655440000. All active sessions have been revoked. */
  message!: string;
}
