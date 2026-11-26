import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto.js';

export class QueryUsersDto extends PaginationDto {
  @ApiPropertyOptional({
    description: 'Search term matched against name, email, and phone',
    example: 'john',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    description: 'Filter by role',
    enum: ['Admin', 'Salesman'],
  })
  @IsOptional()
  @IsIn(['Admin', 'Salesman', 'admin', 'salesman'], {
    message: 'Role must be either Admin or Salesman',
  })
  role?: string;

  @ApiPropertyOptional({
    description: 'Filter by status',
    enum: ['Active', 'Inactive'],
  })
  @IsOptional()
  @IsIn(['Active', 'Inactive', 'active', 'inactive'], {
    message: 'Status must be either Active or Inactive',
  })
  status?: string;
}
