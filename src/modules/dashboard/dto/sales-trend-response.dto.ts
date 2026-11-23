export class TrendPeriodMetaDto {
  interval!: 'day' | 'month';
  limit!: number;
  page!: number;
  hasPrevious!: boolean;
  hasNext!: boolean;
  startDate!: string;
  endDate!: string;
}

export class TrendPointDto {
  label!: string;
  date!: string;
  amount!: number;
  count!: number;
}

export class SalesTrendResponseDto {
  period!: TrendPeriodMetaDto;
  points!: TrendPointDto[];
  totalRevenue!: number;
  totalOrders!: number;
}
