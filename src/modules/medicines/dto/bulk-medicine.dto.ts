import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { MedicineResponseDto } from './medicine-response.dto.js';

export class BulkCreateMedicineItemDto {
  @ApiProperty({ example: 'Napa Extra' })
  @IsString()
  @IsNotEmpty({ message: 'Medicine name is required' })
  name!: string;

  @ApiProperty({ example: 'Paracetamol + Caffeine' })
  @IsString()
  @IsNotEmpty({ message: 'Generic name is required' })
  genericName!: string;

  @ApiProperty({ example: '500mg + 65mg' })
  @IsString()
  @IsNotEmpty({ message: 'Strength is required' })
  strength!: string;

  @ApiProperty({ example: 'Tablet' })
  @IsString()
  @IsNotEmpty({ message: 'Dosage form is required' })
  dosageForm!: string;

  @ApiProperty({ example: 'Beximco Pharmaceuticals Ltd' })
  @IsString()
  @IsNotEmpty({ message: 'Manufacturer is required' })
  manufacturer!: string;

  @ApiProperty({ example: 'Analgesic' })
  @IsString()
  @IsNotEmpty({ message: 'Category is required' })
  category!: string;

  @ApiProperty({ example: 3.5 })
  @Type(() => Number)
  @IsNumber({}, { message: 'Selling price must be a valid number' })
  @IsPositive({ message: 'Selling price must be greater than 0' })
  sellingPrice!: number;

  @ApiProperty({ example: 'Piece' })
  @IsString()
  @IsNotEmpty({ message: 'Unit is required' })
  unit!: string;

  @ApiPropertyOptional({ example: 'Shelf A-1' })
  @IsOptional()
  @IsString()
  shelfLocation?: string;

  @ApiPropertyOptional({ example: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minStockAlert?: number = 20;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean = true;

  @ApiPropertyOptional({ example: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  initialStock?: number = 0;

  @ApiProperty({ example: 'BX-2026-01' })
  @IsString()
  @IsNotEmpty({ message: 'Batch number is required' })
  batchNumber!: string;

  @ApiProperty({ example: '2028-12-31' })
  @IsString()
  @IsNotEmpty({ message: 'Expiry date is required' })
  expiryDate!: string;

  @ApiPropertyOptional({ example: '2026-01-01' })
  @IsOptional()
  @IsString()
  mfgDate?: string;
}

export class BulkCreateMedicinesDto {
  @ApiProperty({ type: [BulkCreateMedicineItemDto] })
  @IsArray()
  @ArrayNotEmpty({ message: 'medicines list must not be empty' })
  @ValidateNested({ each: true })
  @Type(() => BulkCreateMedicineItemDto)
  medicines!: BulkCreateMedicineItemDto[];
}

export class BulkRestockItemDto {
  @ApiProperty({
    example: 'Napa Extra',
    description: 'Medicine brand name or UUID',
  })
  @IsString()
  @IsNotEmpty({ message: 'Medicine identifier (name or ID) is required' })
  medicineIdentifier!: string;

  @ApiProperty({ example: 'BX-2026-99' })
  @IsString()
  @IsNotEmpty({ message: 'Batch number is required' })
  batchNumber!: string;

  @ApiProperty({ example: '2028-12-31' })
  @IsDateString({}, { message: 'Expiry date must be in YYYY-MM-DD format' })
  @IsNotEmpty({ message: 'Expiry date is required' })
  expiryDate!: string;

  @ApiProperty({ example: 100 })
  @Type(() => Number)
  @IsInt({ message: 'Quantity must be an integer' })
  @IsPositive({ message: 'Quantity must be greater than 0' })
  quantity!: number;

  @ApiPropertyOptional({ example: '2026-01-10' })
  @IsOptional()
  @IsDateString(
    {},
    { message: 'Manufacturing date must be in YYYY-MM-DD format' },
  )
  mfgDate?: string;
}

export class BulkRestockMedicinesDto {
  @ApiProperty({ type: [BulkRestockItemDto] })
  @IsArray()
  @ArrayNotEmpty({ message: 'Restock list must not be empty' })
  @ValidateNested({ each: true })
  @Type(() => BulkRestockItemDto)
  items!: BulkRestockItemDto[];
}

export class BulkRowErrorDto {
  @ApiProperty({ example: 2 })
  row!: number;

  @ApiPropertyOptional({ example: 'Napa Extra' })
  identifier?: string;

  @ApiProperty({ example: 'Invalid dosageForm "Liquid"' })
  error!: string;
}

export class BulkMedicineResultDto {
  @ApiProperty({ example: 10 })
  totalRows!: number;

  @ApiProperty({ example: 9 })
  successCount!: number;

  @ApiProperty({ example: 1 })
  failedCount!: number;

  @ApiProperty({ type: [MedicineResponseDto] })
  successful!: MedicineResponseDto[];

  @ApiProperty({ type: [BulkRowErrorDto] })
  errors!: BulkRowErrorDto[];
}

export class BulkRestockSummaryItemDto {
  @ApiProperty({ example: '9a13f281-1234-4b45-a7b2-111122223333' })
  medicineId!: string;

  @ApiProperty({ example: 'Napa Extra' })
  medicineName!: string;

  @ApiProperty({ example: 'BX-2026-99' })
  batchNumber!: string;

  @ApiProperty({ example: 100 })
  quantityAdded!: number;

  @ApiProperty({ example: 150 })
  newBatchStock!: number;

  @ApiProperty({ example: 250 })
  totalMedicineStock!: number;
}

export class BulkRestockResultDto {
  @ApiProperty({ example: 5 })
  totalRows!: number;

  @ApiProperty({ example: 5 })
  successCount!: number;

  @ApiProperty({ example: 0 })
  failedCount!: number;

  @ApiProperty({ type: [BulkRestockSummaryItemDto] })
  successful!: BulkRestockSummaryItemDto[];

  @ApiProperty({ type: [BulkRowErrorDto] })
  errors!: BulkRowErrorDto[];
}
