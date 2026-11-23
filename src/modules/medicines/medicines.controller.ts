import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  ApiArrayEnvelope,
  ApiEnvelope,
  ApiPaginatedEnvelope,
} from '../../common/decorators/api-envelope.decorator.js';
import { Auth } from '../../common/decorators/auth.decorator.js';
import { Role } from '../../common/types/role.enum.js';
import {
  BulkCreateMedicinesDto,
  BulkMedicineResultDto,
  BulkRestockMedicinesDto,
  BulkRestockResultDto,
} from './dto/bulk-medicine.dto.js';
import { CreateMedicineDto } from './dto/create-medicine.dto.js';
import { MedicineKpiResponseDto } from './dto/medicine-kpi-response.dto.js';
import { MedicineMetaResponseDto } from './dto/medicine-meta-response.dto.js';
import {
  DeleteMedicineBatchResponseDto,
  DeleteMedicineResponseDto,
  MedicineBatchResponseDto,
  MedicineDetailResponseDto,
  MedicineListItemDto,
  MedicineResponseDto,
  MedicineSearchResultDto,
} from './dto/medicine-response.dto.js';
import { QueryMedicineBatchesDto } from './dto/query-medicine-batches.dto.js';
import { QueryMedicinesDto } from './dto/query-medicines.dto.js';
import { RestockMedicineDto } from './dto/restock-medicine.dto.js';
import { SearchMedicinesQueryDto } from './dto/search-medicines.dto.js';
import { UpdateMedicineBatchDto } from './dto/update-medicine-batch.dto.js';
import { UpdateMedicineDto } from './dto/update-medicine.dto.js';
import { MedicinesService } from './medicines.service.js';

@ApiTags('Medicines')
@Controller('medicines')
export class MedicinesController {
  constructor(private readonly medicinesService: MedicinesService) {}

  @ApiPaginatedEnvelope(MedicineListItemDto)
  @Auth()
  @Get()
  async getAllMedicines(@Query() query: QueryMedicinesDto) {
    return this.medicinesService.getAll(query);
  }

  @ApiEnvelope(MedicineKpiResponseDto)
  @Auth()
  @Get('kpis')
  async getKpis() {
    return this.medicinesService.getKpis();
  }

  @ApiEnvelope(MedicineMetaResponseDto)
  @Auth()
  @Get('meta')
  async getMeta() {
    return this.medicinesService.getMeta();
  }

  @ApiEnvelope(BulkMedicineResultDto, HttpStatus.CREATED)
  @Auth(Role.ADMIN)
  @Post('bulk')
  @HttpCode(HttpStatus.CREATED)
  async bulkCreateMedicines(@Body() dto: BulkCreateMedicinesDto) {
    return this.medicinesService.bulkCreate(dto.medicines);
  }

  @ApiEnvelope(BulkRestockResultDto, HttpStatus.OK)
  @Auth(Role.ADMIN)
  @Post('bulk-restock')
  @HttpCode(HttpStatus.OK)
  async bulkRestockMedicines(@Body() dto: BulkRestockMedicinesDto) {
    return this.medicinesService.bulkRestock(dto.items);
  }

  @ApiArrayEnvelope(MedicineSearchResultDto)
  @Auth()
  @Get('search')
  async searchMedicines(@Query() query: SearchMedicinesQueryDto) {
    return this.medicinesService.searchQuick(query);
  }

  @ApiEnvelope(MedicineDetailResponseDto)
  @Auth()
  @Get(':id')
  async getMedicineById(@Param('id') id: string) {
    return this.medicinesService.getById(id);
  }

  @ApiEnvelope(MedicineResponseDto, HttpStatus.CREATED)
  @Auth(Role.ADMIN)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createMedicine(@Body() dto: CreateMedicineDto) {
    return this.medicinesService.create(dto);
  }

  @ApiEnvelope(MedicineResponseDto)
  @Auth(Role.ADMIN)
  @Patch(':id')
  async updateMedicine(
    @Param('id') id: string,
    @Body() dto: UpdateMedicineDto,
  ) {
    return this.medicinesService.update(id, dto);
  }

  @ApiEnvelope(MedicineResponseDto)
  @Auth(Role.ADMIN)
  @Patch(':id/toggle-status')
  async toggleMedicineStatus(@Param('id') id: string) {
    return this.medicinesService.toggleStatus(id);
  }

  @ApiEnvelope(MedicineResponseDto)
  @Auth(Role.ADMIN)
  @Post(':id/restock')
  async restockMedicine(
    @Param('id') id: string,
    @Body() dto: RestockMedicineDto,
  ) {
    return this.medicinesService.restock(id, dto);
  }

  @ApiEnvelope(DeleteMedicineResponseDto)
  @Auth(Role.ADMIN)
  @Delete(':id')
  async deleteMedicine(@Param('id') id: string) {
    return this.medicinesService.delete(id);
  }

  @ApiPaginatedEnvelope(MedicineBatchResponseDto)
  @Auth()
  @Get(':id/batches')
  async getMedicineBatches(
    @Param('id') id: string,
    @Query() query: QueryMedicineBatchesDto,
  ) {
    return this.medicinesService.getBatches(id, query);
  }

  @ApiEnvelope(MedicineBatchResponseDto)
  @Auth(Role.ADMIN)
  @Patch(':id/batches/:batchId')
  async updateMedicineBatch(
    @Param('id') id: string,
    @Param('batchId') batchId: string,
    @Body() dto: UpdateMedicineBatchDto,
  ) {
    return this.medicinesService.updateBatch(id, batchId, dto);
  }

  @ApiEnvelope(DeleteMedicineBatchResponseDto)
  @Auth(Role.ADMIN)
  @Delete(':id/batches/:batchId')
  async deleteMedicineBatch(
    @Param('id') id: string,
    @Param('batchId') batchId: string,
  ) {
    return this.medicinesService.deleteBatch(id, batchId);
  }
}
