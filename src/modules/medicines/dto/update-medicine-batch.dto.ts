import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';

export class UpdateMedicineBatchDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Stock must be an integer' })
  @Min(0, { message: 'Stock cannot be negative' })
  stock?: number;

  @IsOptional()
  @IsDateString(
    {},
    { message: 'Expiry date must be a valid ISO date string (YYYY-MM-DD)' },
  )
  expiryDate?: string;

  @IsOptional()
  @IsDateString(
    {},
    {
      message:
        'Manufacturing date must be a valid ISO date string (YYYY-MM-DD)',
    },
  )
  mfgDate?: string;

  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Batch number cannot be empty' })
  batchNumber?: string;
}
