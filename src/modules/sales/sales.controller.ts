import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  ApiEnvelope,
  ApiPaginatedEnvelope,
} from '../../common/decorators/api-envelope.decorator.js';
import { Auth } from '../../common/decorators/auth.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { JwtPayload } from '../../common/interfaces/auth.interface.js';
import { CollectDueDto } from './dto/collect-due.dto.js';
import { CreateSaleDto } from './dto/create-sale.dto.js';
import { QuerySalesDto } from './dto/query-sales.dto.js';
import { SaleResponseDto } from './dto/sale-response.dto.js';
import { SalesService } from './sales.service.js';

@ApiTags('Sales')
@Controller('sales')
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @ApiPaginatedEnvelope(SaleResponseDto)
  @Auth()
  @Get()
  async getAllSales(@Query() query: QuerySalesDto) {
    return this.salesService.getAll(query);
  }

  @ApiEnvelope(SaleResponseDto)
  @Auth()
  @Get(':id')
  async getSaleById(@Param('id') id: string) {
    return this.salesService.getById(id);
  }

  @ApiEnvelope(SaleResponseDto, HttpStatus.CREATED)
  @Auth()
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createSale(
    @Body() dto: CreateSaleDto,
    @CurrentUser() user?: JwtPayload,
  ) {
    return this.salesService.create(dto, user);
  }

  @ApiEnvelope(SaleResponseDto)
  @Auth()
  @Post(':id/collect-due')
  @HttpCode(HttpStatus.OK)
  async collectDue(@Param('id') id: string, @Body() dto: CollectDueDto) {
    return this.salesService.collectDue(id, dto);
  }
}
