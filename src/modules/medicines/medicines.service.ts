import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createPaginationMeta } from '../../common/dto/pagination.dto.js';
import type { PaginatedResult } from '../../common/interfaces/api-response.interface.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  BulkCreateMedicineItemDto,
  BulkMedicineResultDto,
  BulkRestockItemDto,
  BulkRestockResultDto,
  BulkRestockSummaryItemDto,
  BulkRowErrorDto,
} from './dto/bulk-medicine.dto.js';
import { CreateMedicineDto } from './dto/create-medicine.dto.js';
import { MedicineKpiResponseDto } from './dto/medicine-kpi-response.dto.js';
import { MedicineMetaResponseDto } from './dto/medicine-meta-response.dto.js';
import {
  DeleteMedicineBatchResponseDto,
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
import { MedicineBatchDbRow, MedicineDbRow } from './medicines.interface.js';

function extractBatches(obj: unknown): MedicineBatchDbRow[] {
  if (
    typeof obj === 'object' &&
    obj !== null &&
    'batches' in obj &&
    Array.isArray(obj.batches)
  ) {
    return (obj as { batches: MedicineBatchDbRow[] }).batches;
  }
  return [];
}

@Injectable()
export class MedicinesService {
  constructor(private readonly prisma: PrismaService) {}

  private mapBatch(batch: MedicineBatchDbRow): MedicineBatchResponseDto {
    return {
      id: batch.id,
      medicineId: batch.medicineId,
      batchNumber: batch.batchNumber,
      expiryDate: batch.expiryDate,
      mfgDate: batch.mfgDate ?? null,
      stock: batch.stock,
      createdAt: batch.createdAt,
      updatedAt: batch.updatedAt,
    };
  }

  private mapMedicine(
    medicine: MedicineDbRow,
    batches: MedicineBatchDbRow[] = [],
  ): MedicineResponseDto {
    const mappedBatches = batches.map((b) => this.mapBatch(b));
    // Stock is always computed from batches — there is no separate stock column.
    const currentStock = mappedBatches.reduce(
      (sum, b) => sum + Math.max(0, b.stock),
      0,
    );

    return {
      id: medicine.id,
      name: medicine.name,
      genericName: medicine.genericName,
      strength: medicine.strength,
      dosageForm: medicine.dosageForm,
      manufacturer: medicine.manufacturer,
      category: medicine.category,
      sellingPrice: Number(medicine.sellingPrice),
      unit: medicine.unit,
      shelfLocation: medicine.shelfLocation,
      currentStock,
      minStockAlert: medicine.minStockAlert,
      isActive: medicine.isActive,
      createdAt: medicine.createdAt,
      updatedAt: medicine.updatedAt,
      batches: mappedBatches,
    };
  }

  // Wraps the two-step raw SQL build + execute into one call.
  private rawQuery<T extends Record<string, 'pg/int4@1' | 'pg/text@1'>>(
    sql: ReturnType<typeof this.prisma.client.raw.sql>,
    shape: T,
  ) {
    return this.prisma.client.query(sql.returnsRow(shape).build());
  }

  async getAll(
    query: QueryMedicinesDto,
  ): Promise<PaginatedResult<MedicineListItemDto>> {
    const page = Number(query.page) > 0 ? Number(query.page) : 1;
    const limit = Number(query.limit) > 0 ? Number(query.limit) : 10;
    const skip = (page - 1) * limit;

    let dbQuery = this.prisma.medicine.where({});

    if (query.category && query.category !== 'All') {
      dbQuery = dbQuery.where({ category: query.category });
    }

    if (query.manufacturer && query.manufacturer !== 'All') {
      dbQuery = dbQuery.where({ manufacturer: query.manufacturer });
    }

    if (query.dosageForm && query.dosageForm !== 'All') {
      dbQuery = dbQuery.where({ dosageForm: query.dosageForm });
    }

    if (query.status && query.status.toLowerCase() !== 'all') {
      dbQuery = dbQuery.where({
        isActive: query.status.toLowerCase() === 'active',
      });
    }

    if (query.search && query.search.trim()) {
      dbQuery = dbQuery.where((m) =>
        m.name.ilike(`%${query.search!.trim().toLowerCase()}%`),
      );
    }

    const now = new Date();
    const in90Days = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);

    if (query.stockFilter === 'out') {
      dbQuery = dbQuery.where((m) => m.batches.none((b) => b.stock.gt(0)));
    } else if (query.stockFilter === 'expiring') {
      dbQuery = dbQuery.where((m, { fns }) =>
        m.batches.some((b) =>
          fns.and(
            b.stock.gt(0),
            b.expiryDate.gte(now),
            b.expiryDate.lte(in90Days),
          ),
        ),
      );
    } else if (query.stockFilter === 'expired') {
      dbQuery = dbQuery.where((m, { fns }) =>
        m.batches.some((b) => fns.and(b.stock.gt(0), b.expiryDate.lt(now))),
      );
    } else if (query.stockFilter === 'low') {
      // SUM per medicine in PostgreSQL — avoids pulling all batch rows into Node.js.
      const lowStockPlan = this.prisma.client.raw.sql`
        SELECT m.id
        FROM "Medicine" m
        JOIN "MedicineBatch" b ON b."medicineId" = m.id
        WHERE m."isActive" = true AND b.stock > 0
        GROUP BY m.id, m."minStockAlert"
        HAVING SUM(b.stock) <= m."minStockAlert"
      `
        .returnsRow({ id: 'pg/text@1' })
        .build();

      const lowStockRows = (await this.prisma.client.query(lowStockPlan)) as {
        id: string;
      }[];
      dbQuery = dbQuery.where((m) => m.id.in(lowStockRows.map((r) => r.id)));
    }

    const isAsc = (query.sortOrder || 'asc').toLowerCase() === 'asc';
    const orderedQuery = isAsc
      ? dbQuery.orderBy((m) => m.name.asc())
      : dbQuery.orderBy((m) => m.name.desc());

    const [rawRows, totalResult] = await Promise.all([
      orderedQuery.limit(limit).offset(skip).all(),
      dbQuery.aggregate((agg) => ({ count: agg.count() })),
    ]);

    const pageIds = rawRows.map((m) => m.id);
    const batches =
      pageIds.length > 0
        ? await this.prisma.medicineBatch
            .where((b) => b.medicineId.in(pageIds))
            .select('medicineId', 'stock', 'expiryDate')
            .all()
        : [];

    const summaryMap = new Map<
      string,
      {
        currentStock: number;
        earliestExpiryDate: Date | null;
        totalBatchesCount: number;
      }
    >();

    for (const b of batches) {
      let entry = summaryMap.get(b.medicineId);
      if (!entry) {
        entry = {
          currentStock: 0,
          earliestExpiryDate: null,
          totalBatchesCount: 0,
        };
        summaryMap.set(b.medicineId, entry);
      }

      entry.totalBatchesCount += 1;
      const validStock = Math.max(0, b.stock);
      entry.currentStock += validStock;

      if (validStock > 0 && b.expiryDate) {
        const expDate = new Date(b.expiryDate);
        if (!entry.earliestExpiryDate || expDate < entry.earliestExpiryDate) {
          entry.earliestExpiryDate = expDate;
        }
      }
    }

    const data: MedicineListItemDto[] = rawRows.map((m) => {
      const summary = summaryMap.get(m.id) || {
        currentStock: 0,
        earliestExpiryDate: null,
        totalBatchesCount: 0,
      };

      return {
        id: m.id,
        name: m.name,
        genericName: m.genericName,
        strength: m.strength,
        dosageForm: m.dosageForm,
        manufacturer: m.manufacturer,
        category: m.category,
        sellingPrice: Number(m.sellingPrice),
        unit: m.unit,
        shelfLocation: m.shelfLocation,
        currentStock: summary.currentStock,
        minStockAlert: m.minStockAlert,
        isActive: m.isActive,
        earliestExpiryDate: summary.earliestExpiryDate,
        totalBatchesCount: summary.totalBatchesCount,
        createdAt: m.createdAt,
        updatedAt: m.updatedAt,
      };
    });

    return {
      data,
      meta: createPaginationMeta(Number(totalResult?.count || 0), page, limit),
    };
  }

  async getKpis(): Promise<MedicineKpiResponseDto> {
    const now = new Date().toISOString();
    const in90Days = new Date(
      Date.now() + 90 * 24 * 60 * 60 * 1000,
    ).toISOString();

    const [totalResult, stockStats, expiringSoon, expired] = await Promise.all([
      this.prisma.medicine.aggregate((a) => ({ count: a.count() })),

      this.rawQuery(
        this.prisma.client.raw.sql`
          WITH medicine_stocks AS (
            SELECT m.id, m."minStockAlert",
              COALESCE(SUM(b.stock) FILTER (WHERE b.stock > 0), 0) AS total_stock
            FROM "Medicine" m
            LEFT JOIN "MedicineBatch" b ON b."medicineId" = m.id
            WHERE m."isActive" = true
            GROUP BY m.id, m."minStockAlert"
          )
          SELECT
            COUNT(*) FILTER (WHERE total_stock > 0 AND total_stock <= "minStockAlert")::int AS low_stock_count,
            COUNT(*) FILTER (WHERE total_stock = 0)::int AS out_of_stock_count
          FROM medicine_stocks
        `,
        { low_stock_count: 'pg/int4@1', out_of_stock_count: 'pg/int4@1' },
      ),

      this.rawQuery(
        this.prisma.client.raw.sql`
          SELECT COUNT(DISTINCT "medicineId")::int AS count
          FROM "MedicineBatch"
          WHERE stock > 0
            AND "expiryDate" >= ${now}::timestamptz
            AND "expiryDate" <= ${in90Days}::timestamptz
        `,
        { count: 'pg/int4@1' },
      ),

      this.rawQuery(
        this.prisma.client.raw.sql`
          SELECT COUNT(DISTINCT "medicineId")::int AS count
          FROM "MedicineBatch"
          WHERE stock > 0 AND "expiryDate" < ${now}::timestamptz
        `,
        { count: 'pg/int4@1' },
      ),
    ]);

    return {
      totalCatalogue: Number(totalResult?.count ?? 0),
      lowStockCount: Number(stockStats[0]?.low_stock_count ?? 0),
      outOfStockCount: Number(stockStats[0]?.out_of_stock_count ?? 0),
      expiringSoonCount: Number(expiringSoon[0]?.count ?? 0),
      expiredCount: Number(expired[0]?.count ?? 0),
    };
  }

  async getMeta(): Promise<MedicineMetaResponseDto> {
    const [categories, manufacturers, dosageForms] = await Promise.all([
      this.rawQuery(
        this.prisma.client.raw.sql`
          SELECT DISTINCT category FROM "Medicine"
          WHERE category IS NOT NULL
          ORDER BY category ASC
        `,
        { category: 'pg/text@1' },
      ),

      this.rawQuery(
        this.prisma.client.raw.sql`
          SELECT DISTINCT manufacturer FROM "Medicine"
          WHERE manufacturer IS NOT NULL
          ORDER BY manufacturer ASC
        `,
        { manufacturer: 'pg/text@1' },
      ),

      this.rawQuery(
        this.prisma.client.raw.sql`
          SELECT DISTINCT "dosageForm" FROM "Medicine"
          WHERE "dosageForm" IS NOT NULL
          ORDER BY "dosageForm" ASC
        `,
        { dosageForm: 'pg/text@1' },
      ),
    ]);

    return {
      categories: categories.map((r) => r.category),
      manufacturers: manufacturers.map((r) => r.manufacturer),
      dosageForms: dosageForms.map((r) => r.dosageForm),
    };
  }

  async getById(id: string): Promise<MedicineDetailResponseDto> {
    const medicine = await this.prisma.medicine
      .where({ id })
      .include('batches')
      .first();

    if (!medicine) {
      throw new NotFoundException(`Medicine with ID "${id}" not found`);
    }

    return this.mapMedicine(medicine, extractBatches(medicine));
  }

  async searchQuick(
    queryDto: SearchMedicinesQueryDto,
  ): Promise<MedicineSearchResultDto[]> {
    const rawQ = queryDto.q?.trim() || '';
    const limit = Math.min(Math.max(Number(queryDto.limit) || 15, 1), 50);

    let dbQuery = this.prisma.medicine.where({ isActive: true });

    if (queryDto.category && queryDto.category !== 'All') {
      dbQuery = dbQuery.where({ category: queryDto.category.trim() });
    }
    if (queryDto.dosageForm && queryDto.dosageForm !== 'All') {
      dbQuery = dbQuery.where({ dosageForm: queryDto.dosageForm.trim() });
    }
    if (queryDto.manufacturer && queryDto.manufacturer !== 'All') {
      dbQuery = dbQuery.where({ manufacturer: queryDto.manufacturer.trim() });
    }

    if (rawQ) {
      dbQuery = dbQuery.where((m) => m.name.ilike(`%${rawQ}%`));
    }

    const matchedMedicines = await dbQuery
      .orderBy((m) => m.name.asc())
      .limit(limit)
      .all();

    if (matchedMedicines.length === 0) {
      return [];
    }

    const medIds = matchedMedicines.map((m) => m.id);

    const batches = await this.prisma.medicineBatch
      .where((b) => b.medicineId.in(medIds))
      .where((b) => b.stock.gt(0))
      .orderBy((b) => b.expiryDate.asc())
      .all();

    const batchesByMedId = new Map<string, typeof batches>();
    for (const b of batches) {
      const list = batchesByMedId.get(b.medicineId) || [];
      list.push(b);
      batchesByMedId.set(b.medicineId, list);
    }

    const results: MedicineSearchResultDto[] = [];

    for (const m of matchedMedicines) {
      const medBatches = batchesByMedId.get(m.id) || [];
      const currentStock = medBatches.reduce((acc, b) => acc + b.stock, 0);

      if (queryDto.inStockOnly && currentStock <= 0) {
        continue;
      }

      const earliestBatch = medBatches[0];

      results.push({
        id: m.id,
        name: m.name,
        genericName: m.genericName,
        strength: m.strength,
        dosageForm: m.dosageForm,
        manufacturer: m.manufacturer,
        category: m.category,
        sellingPrice: Number(m.sellingPrice),
        unit: m.unit,
        shelfLocation: m.shelfLocation,
        currentStock,
        minStockAlert: m.minStockAlert,
        isActive: m.isActive,
        earliestExpiryDate: earliestBatch ? earliestBatch.expiryDate : null,
        batches: medBatches.map((b) => ({
          id: b.id,
          batchNumber: b.batchNumber,
          expiryDate: b.expiryDate,
          mfgDate: b.mfgDate,
          stock: b.stock,
        })),
      });
    }

    return results;
  }

  async create(dto: CreateMedicineDto): Promise<MedicineResponseDto> {
    const createdMedicine = await this.prisma.medicine.create({
      name: dto.name.trim(),
      genericName: dto.genericName.trim(),
      strength: dto.strength.trim(),
      dosageForm: dto.dosageForm.trim(),
      manufacturer: dto.manufacturer.trim(),
      category: dto.category.trim(),
      sellingPrice: Number(dto.sellingPrice).toFixed(2),
      unit: dto.unit.trim(),
      shelfLocation: dto.shelfLocation?.trim() || null,
      minStockAlert:
        dto.minStockAlert !== undefined ? Number(dto.minStockAlert) : 20,
      isActive: dto.isActive !== undefined ? Boolean(dto.isActive) : true,
    });

    let createdBatch: MedicineBatchDbRow | null = null;
    const initialStock = Number(dto.initialStock) || 0;

    if (dto.batchNumber && dto.expiryDate) {
      createdBatch = await this.prisma.medicineBatch.create({
        medicineId: createdMedicine.id,
        batchNumber: dto.batchNumber.trim(),
        expiryDate: new Date(dto.expiryDate),
        mfgDate: dto.mfgDate ? new Date(dto.mfgDate) : null,
        stock: initialStock,
      });
    }

    return this.mapMedicine(
      createdMedicine,
      createdBatch ? [createdBatch] : [],
    );
  }

  async update(
    id: string,
    dto: UpdateMedicineDto,
  ): Promise<MedicineResponseDto> {
    const existing = await this.prisma.medicine.where({ id }).first();

    if (!existing) {
      throw new NotFoundException(`Medicine with ID "${id}" not found`);
    }

    const updates: Record<string, unknown> = {};
    if (dto.name !== undefined) updates.name = dto.name.trim();
    if (dto.genericName !== undefined)
      updates.genericName = dto.genericName.trim();
    if (dto.strength !== undefined) updates.strength = dto.strength.trim();
    if (dto.dosageForm !== undefined)
      updates.dosageForm = dto.dosageForm.trim();
    if (dto.manufacturer !== undefined)
      updates.manufacturer = dto.manufacturer.trim();
    if (dto.category !== undefined) updates.category = dto.category.trim();
    if (dto.sellingPrice !== undefined)
      updates.sellingPrice = Number(dto.sellingPrice).toFixed(2);
    if (dto.unit !== undefined) updates.unit = dto.unit.trim();
    if (dto.shelfLocation !== undefined)
      updates.shelfLocation = dto.shelfLocation.trim() || null;
    if (dto.minStockAlert !== undefined)
      updates.minStockAlert = Number(dto.minStockAlert);
    if (dto.isActive !== undefined) updates.isActive = Boolean(dto.isActive);

    if (Object.keys(updates).length > 0) {
      await this.prisma.medicine.where({ id }).update(updates);
    }

    const refreshed = await this.prisma.medicine
      .where({ id })
      .include('batches')
      .first();

    return this.mapMedicine(
      refreshed as unknown as MedicineDbRow,
      extractBatches(refreshed),
    );
  }

  async toggleStatus(id: string): Promise<MedicineResponseDto> {
    const existing = await this.prisma.medicine.where({ id }).first();

    if (!existing) {
      throw new NotFoundException(`Medicine with ID "${id}" not found`);
    }

    await this.prisma.medicine
      .where({ id })
      .update({ isActive: !existing.isActive });

    const refreshed = await this.prisma.medicine
      .where({ id })
      .include('batches')
      .first();

    return this.mapMedicine(
      refreshed as unknown as MedicineDbRow,
      extractBatches(refreshed),
    );
  }

  async restock(
    id: string,
    dto: RestockMedicineDto,
  ): Promise<MedicineResponseDto> {
    const existing = await this.prisma.medicine
      .where({ id })
      .include('batches')
      .first();

    if (!existing) {
      throw new NotFoundException(`Medicine with ID "${id}" not found`);
    }

    const batchNumber = dto.batchNumber.trim();
    const expiryDate = new Date(dto.expiryDate);
    const mfgDate = dto.mfgDate ? new Date(dto.mfgDate) : null;
    const quantity = Number(dto.quantity);

    const existingBatches = extractBatches(existing);
    const match = existingBatches.find(
      (b) => b.batchNumber.toLowerCase() === batchNumber.toLowerCase(),
    );

    if (match) {
      await this.prisma.medicineBatch.where({ id: match.id }).update({
        stock: match.stock + quantity,
        expiryDate,
        ...(mfgDate ? { mfgDate } : {}),
      });
    } else {
      await this.prisma.medicineBatch.create({
        medicineId: id,
        batchNumber,
        expiryDate,
        mfgDate,
        stock: quantity,
      });
    }

    const refreshed = await this.prisma.medicine
      .where({ id })
      .include('batches')
      .first();

    return this.mapMedicine(
      refreshed as unknown as MedicineDbRow,
      extractBatches(refreshed),
    );
  }

  async delete(id: string): Promise<{ message: string; id: string }> {
    const existing = await this.prisma.medicine.where({ id }).first();

    if (!existing) {
      throw new NotFoundException(`Medicine with ID "${id}" not found`);
    }

    await this.prisma.medicineBatch.where({ medicineId: id }).deleteAll();
    await this.prisma.medicine.where({ id }).delete();

    return { message: 'Medicine permanently deleted successfully', id };
  }

  async getBatches(
    medicineId: string,
    query: QueryMedicineBatchesDto,
  ): Promise<PaginatedResult<MedicineBatchResponseDto>> {
    const medicine = await this.prisma.medicine
      .where({ id: medicineId })
      .first();

    if (!medicine) {
      throw new NotFoundException(`Medicine with ID "${medicineId}" not found`);
    }

    const page = Number(query.page) > 0 ? Number(query.page) : 1;
    const limit = Number(query.limit) > 0 ? Number(query.limit) : 10;
    const skip = (page - 1) * limit;

    let batchQuery = this.prisma.medicineBatch.where({ medicineId });

    const now = new Date();
    const in90Days = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);

    if (query.status === 'in_stock') {
      batchQuery = batchQuery.where((b) => b.stock.gt(0));
    } else if (query.status === 'out_of_stock') {
      batchQuery = batchQuery.where((b) => b.stock.lte(0));
    } else if (query.status === 'expiring') {
      batchQuery = batchQuery.where((b, { fns }) =>
        fns.and(
          b.stock.gt(0),
          b.expiryDate.gte(now),
          b.expiryDate.lte(in90Days),
        ),
      );
    } else if (query.status === 'expired') {
      batchQuery = batchQuery.where((b) => b.expiryDate.lt(now));
    }

    const isAsc = (query.sortOrder || 'asc').toLowerCase() === 'asc';
    const orderedQuery = isAsc
      ? batchQuery.orderBy((b) => b.expiryDate.asc())
      : batchQuery.orderBy((b) => b.expiryDate.desc());

    const [rawRows, totalResult] = await Promise.all([
      orderedQuery.limit(limit).offset(skip).all(),
      batchQuery.aggregate((agg) => ({ count: agg.count() })),
    ]);

    return {
      data: rawRows.map((b) =>
        this.mapBatch(b as unknown as MedicineBatchDbRow),
      ),
      meta: createPaginationMeta(Number(totalResult?.count || 0), page, limit),
    };
  }

  async updateBatch(
    medicineId: string,
    batchId: string,
    dto: UpdateMedicineBatchDto,
  ): Promise<MedicineBatchResponseDto> {
    const medicine = await this.prisma.medicine
      .where({ id: medicineId })
      .first();

    if (!medicine) {
      throw new NotFoundException(`Medicine with ID "${medicineId}" not found`);
    }

    const batch = await this.prisma.medicineBatch
      .where({ id: batchId, medicineId })
      .first();

    if (!batch) {
      throw new NotFoundException(
        `Batch with ID "${batchId}" not found for this medicine`,
      );
    }

    if (
      dto.batchNumber &&
      dto.batchNumber.trim().toLowerCase() !== batch.batchNumber.toLowerCase()
    ) {
      const existingBatches = await this.prisma.medicineBatch
        .where({ medicineId })
        .all();
      const duplicate = existingBatches.find(
        (b) =>
          b.id !== batchId &&
          b.batchNumber.toLowerCase() === dto.batchNumber!.trim().toLowerCase(),
      );
      if (duplicate) {
        throw new BadRequestException(
          `Batch number "${dto.batchNumber.trim()}" already exists for this medicine`,
        );
      }
    }

    const updates: Record<string, unknown> = {};
    if (dto.stock !== undefined) {
      updates.stock = Number(dto.stock);
    }
    if (dto.expiryDate !== undefined) {
      updates.expiryDate = new Date(dto.expiryDate);
    }
    if (dto.mfgDate !== undefined) {
      updates.mfgDate = dto.mfgDate ? new Date(dto.mfgDate) : null;
    }
    if (dto.batchNumber !== undefined) {
      updates.batchNumber = dto.batchNumber.trim();
    }

    if (Object.keys(updates).length > 0) {
      await this.prisma.medicineBatch.where({ id: batchId }).update(updates);
    }

    const updated = await this.prisma.medicineBatch
      .where({ id: batchId })
      .first();

    return this.mapBatch(updated as unknown as MedicineBatchDbRow);
  }

  async deleteBatch(
    medicineId: string,
    batchId: string,
  ): Promise<DeleteMedicineBatchResponseDto> {
    const medicine = await this.prisma.medicine
      .where({ id: medicineId })
      .first();

    if (!medicine) {
      throw new NotFoundException(`Medicine with ID "${medicineId}" not found`);
    }

    const batch = await this.prisma.medicineBatch
      .where({ id: batchId, medicineId })
      .first();

    if (!batch) {
      throw new NotFoundException(
        `Batch with ID "${batchId}" not found for this medicine`,
      );
    }

    await this.prisma.medicineBatch.where({ id: batchId }).delete();

    return {
      message: 'Medicine batch deleted successfully',
      batchId,
      medicineId,
    };
  }

  async bulkCreate(
    items: BulkCreateMedicineItemDto[],
  ): Promise<BulkMedicineResultDto> {
    const successful: MedicineResponseDto[] = [];
    const errors: BulkRowErrorDto[] = [];

    const existingMedicines = await this.prisma.medicine
      .select('name', 'strength')
      .all();

    const existingKeySet = new Set(
      existingMedicines.map(
        (m) =>
          `${m.name.trim().toLowerCase()}__${m.strength.trim().toLowerCase()}`,
      ),
    );

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const rowNum = i + 1;

      try {
        if (!item.name?.trim()) {
          errors.push({
            row: rowNum,
            identifier: item.name,
            error: 'Medicine name is required',
          });
          continue;
        }
        if (!item.genericName?.trim()) {
          errors.push({
            row: rowNum,
            identifier: item.name,
            error: 'Generic name is required',
          });
          continue;
        }
        if (!item.strength?.trim()) {
          errors.push({
            row: rowNum,
            identifier: item.name,
            error: 'Strength is required',
          });
          continue;
        }
        if (!item.dosageForm?.trim()) {
          errors.push({
            row: rowNum,
            identifier: item.name,
            error: 'Dosage form is required',
          });
          continue;
        }
        if (!item.manufacturer?.trim()) {
          errors.push({
            row: rowNum,
            identifier: item.name,
            error: 'Manufacturer is required',
          });
          continue;
        }
        if (!item.category?.trim()) {
          errors.push({
            row: rowNum,
            identifier: item.name,
            error: 'Category is required',
          });
          continue;
        }
        const price = Number(item.sellingPrice);
        if (isNaN(price) || price <= 0) {
          errors.push({
            row: rowNum,
            identifier: item.name,
            error: 'Selling price must be greater than 0',
          });
          continue;
        }
        if (!item.unit?.trim()) {
          errors.push({
            row: rowNum,
            identifier: item.name,
            error: 'Unit is required',
          });
          continue;
        }
        if (!item.batchNumber?.trim()) {
          errors.push({
            row: rowNum,
            identifier: item.name,
            error: 'Batch number is required',
          });
          continue;
        }
        if (!item.expiryDate?.trim()) {
          errors.push({
            row: rowNum,
            identifier: item.name,
            error: 'Expiry date is required',
          });
          continue;
        }

        const compositeKey = `${item.name.trim().toLowerCase()}__${item.strength.trim().toLowerCase()}`;
        if (existingKeySet.has(compositeKey)) {
          errors.push({
            row: rowNum,
            identifier: item.name,
            error: `Medicine "${item.name}" with strength "${item.strength}" already exists in catalogue`,
          });
          continue;
        }

        const expiryDate = new Date(item.expiryDate.trim());
        if (isNaN(expiryDate.getTime())) {
          errors.push({
            row: rowNum,
            identifier: item.name,
            error: `Invalid expiryDate "${item.expiryDate}"`,
          });
          continue;
        }

        const createdMedicine = await this.prisma.client.transaction(
          async (tx) => {
            const med = await tx.orm.public.Medicine.create({
              name: item.name.trim(),
              genericName: item.genericName.trim(),
              strength: item.strength.trim(),
              dosageForm: item.dosageForm.trim(),
              manufacturer: item.manufacturer.trim(),
              category: item.category.trim(),
              sellingPrice: price.toFixed(2),
              unit: item.unit.trim(),
              shelfLocation: item.shelfLocation?.trim() || null,
              minStockAlert:
                item.minStockAlert !== undefined &&
                !isNaN(Number(item.minStockAlert))
                  ? Number(item.minStockAlert)
                  : 20,
              isActive:
                item.isActive !== undefined ? Boolean(item.isActive) : true,
            });

            const batch = await tx.orm.public.MedicineBatch.create({
              medicineId: med.id,
              batchNumber: item.batchNumber.trim(),
              expiryDate,
              mfgDate: item.mfgDate?.trim()
                ? new Date(item.mfgDate.trim())
                : null,
              stock: Number(item.initialStock) || 0,
            });

            return { med, batch };
          },
        );

        existingKeySet.add(compositeKey);
        successful.push(
          this.mapMedicine(createdMedicine.med, [createdMedicine.batch]),
        );
      } catch (err: unknown) {
        errors.push({
          row: rowNum,
          identifier: item.name,
          error: (err as Error)?.message || 'Failed to create medicine',
        });
      }
    }

    return {
      totalRows: items.length,
      successCount: successful.length,
      failedCount: errors.length,
      successful,
      errors,
    };
  }

  async bulkRestock(
    items: BulkRestockItemDto[],
  ): Promise<BulkRestockResultDto> {
    const successful: BulkRestockSummaryItemDto[] = [];
    const errors: BulkRowErrorDto[] = [];

    const identifiers = Array.from(
      new Set(
        items
          .map((i) => i.medicineIdentifier?.trim())
          .filter((id): id is string => Boolean(id)),
      ),
    );

    const matchingMedicines =
      identifiers.length > 0
        ? await this.prisma.medicine
            .where((m, { fns }) =>
              fns.or(
                m.id.in(identifiers),
                m.name.in(identifiers),
                ...identifiers.map((name) => m.name.ilike(name)),
              ),
            )
            .include('batches')
            .all()
        : [];

    const idMap = new Map<string, (typeof matchingMedicines)[0]>();
    const nameMap = new Map<string, (typeof matchingMedicines)[0]>();
    for (const m of matchingMedicines) {
      idMap.set(m.id, m);
      nameMap.set(m.name.trim().toLowerCase(), m);
    }

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const rowNum = i + 1;

      try {
        const identifier = item.medicineIdentifier?.trim();
        if (!identifier) {
          errors.push({
            row: rowNum,
            identifier,
            error: 'Medicine identifier (name or ID) is required',
          });
          continue;
        }

        const med =
          idMap.get(identifier) || nameMap.get(identifier.toLowerCase());
        if (!med) {
          errors.push({
            row: rowNum,
            identifier,
            error: `Medicine "${identifier}" was not found in catalogue`,
          });
          continue;
        }

        const batchNumber = item.batchNumber?.trim();
        if (!batchNumber) {
          errors.push({
            row: rowNum,
            identifier,
            error: 'Batch number is required',
          });
          continue;
        }

        const quantity = Number(item.quantity);
        if (isNaN(quantity) || quantity <= 0) {
          errors.push({
            row: rowNum,
            identifier,
            error: 'Restock quantity must be a positive integer',
          });
          continue;
        }

        const expiryDate = new Date(item.expiryDate);
        if (isNaN(expiryDate.getTime())) {
          errors.push({
            row: rowNum,
            identifier,
            error: `Invalid expiryDate "${item.expiryDate}"`,
          });
          continue;
        }

        const mfgDate = item.mfgDate?.trim()
          ? new Date(item.mfgDate.trim())
          : null;
        const batches: MedicineBatchDbRow[] = extractBatches(med);
        const match = batches.find(
          (b) => b.batchNumber.toLowerCase() === batchNumber.toLowerCase(),
        );

        let newBatchStock = quantity;
        await this.prisma.client.transaction(async (tx) => {
          if (match) {
            newBatchStock = match.stock + quantity;
            await tx.orm.public.MedicineBatch.where({ id: match.id }).update({
              stock: newBatchStock,
              expiryDate,
              ...(mfgDate ? { mfgDate } : {}),
            });
            match.stock = newBatchStock;
          } else {
            const createdBatch = await tx.orm.public.MedicineBatch.create({
              medicineId: med.id,
              batchNumber,
              expiryDate,
              mfgDate,
              stock: quantity,
            });
            batches.push(createdBatch);
          }
        });

        successful.push({
          medicineId: med.id,
          medicineName: med.name,
          batchNumber,
          quantityAdded: quantity,
          newBatchStock,
          totalMedicineStock: batches.reduce(
            (sum, b) => sum + Math.max(0, b.stock),
            0,
          ),
        });
      } catch (err: unknown) {
        errors.push({
          row: rowNum,
          identifier: item.medicineIdentifier,
          error: (err as Error)?.message || 'Failed to restock medicine',
        });
      }
    }

    return {
      totalRows: items.length,
      successCount: successful.length,
      failedCount: errors.length,
      successful,
      errors,
    };
  }
}
