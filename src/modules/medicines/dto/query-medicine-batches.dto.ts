import { IsIn, IsOptional, IsString } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto.js';

export class QueryMedicineBatchesDto extends PaginationDto {
  @IsOptional()
  @IsString()
  @IsIn(['all', 'in_stock', 'out_of_stock', 'expiring', 'expired'])
  status?: 'all' | 'in_stock' | 'out_of_stock' | 'expiring' | 'expired' = 'all';

  @IsOptional()
  @IsString()
  @IsIn(['asc', 'desc', 'ASC', 'DESC'])
  sortOrder?: 'asc' | 'desc' = 'asc';
}
