import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
} from 'class-validator';

export class RestockMedicineDto {
  @IsString()
  @IsNotEmpty({ message: 'Batch number is required' })
  batchNumber!: string;

  @IsDateString(
    {},
    { message: 'Expiry date must be a valid ISO date string (YYYY-MM-DD)' },
  )
  @IsNotEmpty({ message: 'Expiry date is required' })
  expiryDate!: string;

  @IsOptional()
  @IsDateString(
    {},
    {
      message:
        'Manufacturing date must be a valid ISO date string (YYYY-MM-DD)',
    },
  )
  mfgDate?: string;

  @Type(() => Number)
  @IsInt({ message: 'Quantity must be an integer' })
  @IsPositive({ message: 'Restock quantity must be greater than 0' })
  quantity!: number;
}
