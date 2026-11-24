import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiEnvelope } from '../../common/decorators/api-envelope.decorator.js';
import { Auth } from '../../common/decorators/auth.decorator.js';
import { DashboardService } from './dashboard.service.js';
import { DashboardSummaryResponseDto } from './dto/dashboard-summary-response.dto.js';
import { QuerySalesTrendDto } from './dto/query-sales-trend.dto.js';
import { SalesTrendResponseDto } from './dto/sales-trend-response.dto.js';

@ApiTags('Dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @ApiEnvelope(DashboardSummaryResponseDto)
  @Auth()
  @Get('summary')
  async getSummary() {
    return this.dashboardService.getSummary();
  }

  @ApiEnvelope(SalesTrendResponseDto)
  @Auth()
  @Get('sales-trend')
  async getSalesTrend(@Query() query: QuerySalesTrendDto) {
    return this.dashboardService.getSalesTrend(query);
  }
}
