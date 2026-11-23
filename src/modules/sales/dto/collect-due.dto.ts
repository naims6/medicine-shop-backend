import { Type } from 'class-transformer';
import { IsNumber, IsOptional, IsPositive, IsString } from 'class-validator';

export class CollectDueDto {
  @Type(() => Number)
  @IsNumber({}, { message: 'Payment amount must be a number' })
  @IsPositive({ message: 'Payment amount must be greater than 0' })
  paymentAmount!: number;

  @IsOptional()
  @IsString()
  notes?: string;
}
