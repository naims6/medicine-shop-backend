import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateSaleItemDto {
  @IsString()
  @IsNotEmpty({ message: 'Medicine ID is required' })
  medicineId!: string;

  @Type(() => Number)
  @IsInt({ message: 'Quantity must be an integer' })
  @Min(1, { message: 'Quantity must be at least 1' })
  quantity!: number;

  @Type(() => Number)
  @IsNumber({}, { message: 'Unit price must be a number' })
  @Min(0, { message: 'Unit price cannot be negative' })
  unitPrice!: number;

  @IsOptional()
  @IsString()
  batchNumber?: string;

  @IsOptional()
  @IsString()
  expiryDate?: string;
}

export class CreateSaleDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Sale must include at least one item' })
  @ValidateNested({ each: true })
  @Type(() => CreateSaleItemDto)
  items!: CreateSaleItemDto[];

  @IsOptional()
  @IsString()
  customerName?: string;

  @IsOptional()
  @IsString()
  customerPhone?: string;

  @IsOptional()
  @IsIn(['percentage', 'fixed'], {
    message: 'Discount type must be percentage or fixed',
  })
  discountType?: 'percentage' | 'fixed' = 'percentage';

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0, { message: 'Discount value cannot be negative' })
  discountValue?: number = 0;

  @IsOptional()
  @IsIn(['Cash', 'Owing'], { message: 'Payment method must be Cash or Owing' })
  paymentMethod?: 'Cash' | 'Owing' = 'Cash';

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0, { message: 'Amount received cannot be negative' })
  amountReceived?: number = 0;

  @IsOptional()
  @IsString()
  notes?: string;
}
