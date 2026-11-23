import { IsIn, IsOptional, IsString } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto.js';

export class QueryMedicinesDto extends PaginationDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  manufacturer?: string;

  @IsOptional()
  @IsString()
  dosageForm?: string;

  @IsOptional()
  @IsString()
  @IsIn(['all', 'active', 'inactive', 'All', 'Active', 'Inactive'])
  status?: string = 'all';

  @IsOptional()
  @IsString()
  @IsIn(['all', 'low', 'out', 'expiring', 'expired'])
  stockFilter?: 'all' | 'low' | 'out' | 'expiring' | 'expired' = 'all';

  @IsOptional()
  @IsString()
  @IsIn(['name', 'sellingPrice', 'createdAt', 'currentStock'])
  sortBy?: 'name' | 'sellingPrice' | 'createdAt' | 'currentStock' = 'createdAt';

  @IsOptional()
  @IsString()
  @IsIn(['asc', 'desc', 'ASC', 'DESC'])
  sortOrder?: 'asc' | 'desc' = 'desc';
}
