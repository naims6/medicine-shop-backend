/**
 * User response DTO — matches the SafeUser shape returned by UsersService.sanitizeUser().
 * Reused across Auth and Users modules wherever user data is returned.
 */
export class UserResponseDto {
  /** @example 1 */
  id!: number;

  /** @example Naim */
  name!: string;

  /** @example naim@shodesh.com */
  email!: string;

  /** @example Admin */
  role!: string;

  /** @example Active */
  status!: string;

  /** @example 01712345678 */
  phone!: string | null;

  /** @example false */
  isDeleted!: boolean;

  /** @example 2026-11-22T12:00:00.000Z */
  createdAt!: Date;

  /** @example 2026-11-22T12:00:00.000Z */
  updatedAt!: Date;
}
