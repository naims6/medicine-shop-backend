/** Response for DELETE /users/:id */
export class DeleteUserResponseDto {
  /** @example true */
  success!: boolean;

  /** @example User with id 1 deleted successfully */
  message!: string;
}
