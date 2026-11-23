import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
  MinLength,
} from 'class-validator';

export class CreateMedicineDto {
  @IsString()
  @IsNotEmpty({ message: 'Medicine name is required' })
  @MinLength(2, { message: 'Medicine name must be at least 2 characters' })
  name!: string;

  @IsString()
  @IsNotEmpty({ message: 'Generic name is required' })
  @MinLength(2, { message: 'Generic name must be at least 2 characters' })
  genericName!: string;

  @IsString()
  @IsNotEmpty({ message: 'Strength is required (e.g. 500mg, 20mg)' })
  strength!: string;

  @IsString()
  @IsNotEmpty({ message: 'Dosage form is required' })
  dosageForm!: string;

  @IsString()
  @IsNotEmpty({ message: 'Manufacturer is required' })
  @MinLength(2, { message: 'Manufacturer must be at least 2 characters' })
  manufacturer!: string;

  @IsString()
  @IsNotEmpty({ message: 'Category is required' })
  category!: string;

  @Type(() => Number)
  @IsNumber({}, { message: 'Selling price must be a valid number' })
  @IsPositive({ message: 'Selling price must be greater than 0' })
  sellingPrice!: number;

  @IsString()
  @IsNotEmpty({ message: 'Unit is required (e.g. Piece, Strip, Bottle)' })
  unit!: string;

  @IsOptional()
  @IsString()
  shelfLocation?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Min stock alert must be an integer' })
  @Min(0, { message: 'Alert threshold cannot be negative' })
  minStockAlert?: number = 20;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean = true;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  initialStock?: number = 0;

  @IsString()
  @IsNotEmpty({ message: 'Batch number is required' })
  batchNumber!: string;

  @IsString()
  @IsNotEmpty({ message: 'Expiry date is required' })
  expiryDate!: string;

  @IsOptional()
  @IsString()
  mfgDate?: string;
}
