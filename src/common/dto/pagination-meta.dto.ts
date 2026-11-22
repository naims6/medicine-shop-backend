/**
 * Pagination metadata shape returned by the TransformInterceptor
 * for paginated endpoints.
 */
export class PaginationMetaDto {
  /** @example 1 */
  page!: number;

  /** @example 10 */
  limit!: number;

  /** @example 50 */
  total!: number;

  /** @example 5 */
  totalPages!: number;

  /** @example true */
  hasNextPage!: boolean;

  /** @example false */
  hasPreviousPage!: boolean;
}
