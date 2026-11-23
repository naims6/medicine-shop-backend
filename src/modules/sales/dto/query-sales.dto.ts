import { IsIn, IsOptional, IsString } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto.js';

export class QuerySalesDto extends PaginationDto {
  @IsOptional()
  @IsString()
  query?: string;

  @IsOptional()
  @IsIn(['Cash', 'Owing', 'All'])
  paymentMethod?: 'Cash' | 'Owing' | 'All';

  @IsOptional()
  @IsIn(['cleared', 'partially_paid', 'unpaid', 'All'])
  dueStatus?: 'cleared' | 'partially_paid' | 'unpaid' | 'All';

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;
}
