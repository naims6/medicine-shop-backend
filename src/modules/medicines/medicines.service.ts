import { Injectable, NotFoundException } from '@nestjs/common';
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
  MedicineBatchResponseDto,
  MedicineResponseDto,
} from './dto/medicine-response.dto.js';
import { QueryMedicinesDto } from './dto/query-medicines.dto.js';
import { RestockMedicineDto } from './dto/restock-medicine.dto.js';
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

function generateDefaultBatchNumber(manufacturer: string): string {
  const prefix = manufacturer.toLowerCase().includes('beximco')
    ? 'BX'
    : manufacturer.toLowerCase().includes('square')
      ? 'SQ'
      : manufacturer.toLowerCase().includes('renata')
        ? 'REN'
        : 'BT';
  const yearSuffix = new Date().getFullYear().toString().slice(-2);
  const randomSuffix = Math.floor(100 + Math.random() * 900);
  return `${prefix}-${yearSuffix}${randomSuffix}`;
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
    const mappedBatches = (batches || []).map((b) => this.mapBatch(b));
    // Dynamic single source of truth: stock is ALWAYS computed from batches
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
      sellingPrice: medicine.sellingPrice,
      unit: medicine.unit,
      shelfLocation: medicine.shelfLocation,
      currentStock,
      minStockAlert: medicine.minStockAlert,
      isActive: medicine.isActive,
      isDeleted: medicine.isDeleted,
      createdAt: medicine.createdAt,
      updatedAt: medicine.updatedAt,
      batches: mappedBatches,
    };
  }

  /**
   * Database-level paginated search, filter, and ordering (Option A).
   * Runs LIMIT, OFFSET, and COUNT entirely in PostgreSQL.
   */
  async getAll(
    query: QueryMedicinesDto,
  ): Promise<PaginatedResult<MedicineResponseDto>> {
    const page = Number(query.page) > 0 ? Number(query.page) : 1;
    const limit = Number(query.limit) > 0 ? Number(query.limit) : 10;
    const skip = (page - 1) * limit;

    let dbQuery = this.prisma.medicine.where({ isDeleted: false });

    // Category filter
    if (query.category && query.category !== 'All') {
      dbQuery = dbQuery.where({ category: query.category });
    }

    // Manufacturer filter
    if (query.manufacturer && query.manufacturer !== 'All') {
      dbQuery = dbQuery.where({ manufacturer: query.manufacturer });
    }

    // Dosage Form filter
    if (query.dosageForm && query.dosageForm !== 'All') {
      dbQuery = dbQuery.where({ dosageForm: query.dosageForm });
    }

    // Status filter (Active / Inactive)
    if (query.status && query.status.toLowerCase() !== 'all') {
      const isActive = query.status.toLowerCase() === 'active';
      dbQuery = dbQuery.where({ isActive });
    }

    // Search: ONLY by medicine brand name
    if (query.search && query.search.trim()) {
      const term = `%${query.search.trim().toLowerCase()}%`;
      dbQuery = dbQuery.where((m) => m.name.ilike(term));
    }

    // Stock & Expiry filters derived directly from database queries (Single Source of Truth)
    const now = new Date();
    const in90Days = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);

    if (query.stockFilter === 'out') {
      // Out of stock: medicines that have NO batches with stock > 0
      // Executed as an EXISTS subquery directly in PostgreSQL
      dbQuery = dbQuery.where((m) => m.batches.none((b) => b.stock.gt(0)));
    } else if (query.stockFilter === 'expiring') {
      // Medicines that have batches expiring within 90 days with remaining stock
      // Executed as an EXISTS subquery directly in PostgreSQL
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
      // Medicines that have batches with remaining stock that already expired
      // Executed as an EXISTS subquery directly in PostgreSQL
      dbQuery = dbQuery.where((m, { fns }) =>
        m.batches.some((b) => fns.and(b.stock.gt(0), b.expiryDate.lt(now))),
      );
    } else if (query.stockFilter === 'low') {
      // Low stock: sum of batches > 0 and <= minStockAlert
      // Aggregated in PostgreSQL via GROUP BY & HAVING, transferring ONLY matching IDs
      const lowStockPlan = this.prisma.client.raw.sql`
        SELECT m.id
        FROM "Medicine" m
        JOIN "MedicineBatch" b ON b."medicineId" = m.id
        WHERE m."isDeleted" = false AND m."isActive" = true AND b.stock > 0
        GROUP BY m.id, m."minStockAlert"
        HAVING SUM(b.stock) <= m."minStockAlert"
      `
        .returnsRow({ id: 'pg/text@1' })
        .build();

      const lowStockRows = (await this.prisma.client.query(lowStockPlan)) as {
        id: string;
      }[];
      const lowStockIds = lowStockRows.map((r) => r.id);

      dbQuery = dbQuery.where((m) => m.id.in(lowStockIds));
    }

    // Sort order: Alphabetically by medicine brand name
    const isAsc = (query.sortOrder || 'asc').toLowerCase() === 'asc';
    const orderedQuery = isAsc
      ? dbQuery.orderBy((m) => m.name.asc())
      : dbQuery.orderBy((m) => m.name.desc());

    // Execute paginated slice and total count simultaneously in PostgreSQL
    const [rawRows, totalResult] = await Promise.all([
      orderedQuery.limit(limit).offset(skip).include('batches').all(),
      dbQuery.aggregate((agg) => ({
        count: agg.count(),
      })),
    ]);

    const total = Number(totalResult?.count || 0);
    // Node.js only maps the exact 10 paginated rows returned by PostgreSQL
    const data = rawRows.map((m) =>
      this.mapMedicine(m as unknown as MedicineDbRow, extractBatches(m)),
    );

    return {
      data,
      meta: createPaginationMeta(total, page, limit),
    };
  }

  private rawQuery<T extends Record<string, 'pg/int4@1' | 'pg/text@1'>>(
    sql: ReturnType<typeof this.prisma.client.raw.sql>,
    shape: T,
  ) {
    return this.prisma.client.query(sql.returnsRow(shape).build());
  }

  async getKpis(): Promise<MedicineKpiResponseDto> {
    const now = new Date().toISOString();
    const in90Days = new Date(
      Date.now() + 90 * 24 * 60 * 60 * 1000,
    ).toISOString();

    const [totalResult, stockStats, expiringSoon, expired] = await Promise.all([
      this.prisma.medicine
        .where({ isDeleted: false })
        .aggregate((a) => ({ count: a.count() })),

      this.rawQuery(
        this.prisma.client.raw.sql`
          WITH medicine_stocks AS (
            SELECT m.id, m."minStockAlert",
              COALESCE(SUM(b.stock) FILTER (WHERE b.stock > 0), 0) AS total_stock
            FROM "Medicine" m
            LEFT JOIN "MedicineBatch" b ON b."medicineId" = m.id
            WHERE m."isDeleted" = false AND m."isActive" = true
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
          WHERE "isDeleted" = false AND category IS NOT NULL
          ORDER BY category ASC
        `,
        { category: 'pg/text@1' },
      ),

      this.rawQuery(
        this.prisma.client.raw.sql`
          SELECT DISTINCT manufacturer FROM "Medicine"
          WHERE "isDeleted" = false AND manufacturer IS NOT NULL
          ORDER BY manufacturer ASC
        `,
        { manufacturer: 'pg/text@1' },
      ),

      this.rawQuery(
        this.prisma.client.raw.sql`
          SELECT DISTINCT "dosageForm" FROM "Medicine"
          WHERE "isDeleted" = false AND "dosageForm" IS NOT NULL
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

  async getById(id: string): Promise<MedicineResponseDto> {
    const medicine = await this.prisma.medicine
      .where({ id, isDeleted: false })
      .include('batches')
      .first();

    if (!medicine) {
      throw new NotFoundException(`Medicine with ID "${id}" not found`);
    }

    return this.mapMedicine(medicine, extractBatches(medicine));
  }

  async create(dto: CreateMedicineDto): Promise<MedicineResponseDto> {
    const initialStock = Number(dto.initialStock) || 0;
    const defaultBatchNumber =
      dto.batchNumber?.trim() || generateDefaultBatchNumber(dto.manufacturer);

    const twoYearsLater = new Date();
    twoYearsLater.setFullYear(twoYearsLater.getFullYear() + 2);
    const defaultExpiry = dto.expiryDate
      ? new Date(dto.expiryDate)
      : twoYearsLater;
    const mfgDate = dto.mfgDate ? new Date(dto.mfgDate) : null;

    // 1. Create Medicine master record (Option A: no redundant currentStock column)
    const createdMedicine = await this.prisma.medicine.create({
      name: dto.name.trim(),
      genericName: dto.genericName.trim(),
      strength: dto.strength.trim(),
      dosageForm: dto.dosageForm.trim(),
      manufacturer: dto.manufacturer.trim(),
      category: dto.category.trim(),
      sellingPrice: Number(dto.sellingPrice),
      unit: dto.unit.trim(),
      shelfLocation: dto.shelfLocation?.trim() || null,
      minStockAlert:
        dto.minStockAlert !== undefined ? Number(dto.minStockAlert) : 20,
      isActive: dto.isActive !== undefined ? Boolean(dto.isActive) : true,
      isDeleted: false,
    });

    // 2. Create initial batch if stock > 0 or batch explicitly provided
    let createdBatch: MedicineBatchDbRow | null = null;
    if (initialStock > 0 || dto.batchNumber) {
      const b = await this.prisma.medicineBatch.create({
        medicineId: createdMedicine.id,
        batchNumber: defaultBatchNumber,
        expiryDate: defaultExpiry,
        mfgDate,
        stock: initialStock,
      });
      createdBatch = b;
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
    const existing = await this.prisma.medicine
      .where({ id, isDeleted: false })
      .include('batches')
      .first();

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
      updates.sellingPrice = Number(dto.sellingPrice);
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
    const existing = await this.prisma.medicine
      .where({ id, isDeleted: false })
      .include('batches')
      .first();

    if (!existing) {
      throw new NotFoundException(`Medicine with ID "${id}" not found`);
    }

    const newStatus = !existing.isActive;
    await this.prisma.medicine.where({ id }).update({ isActive: newStatus });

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
      .where({ id, isDeleted: false })
      .include('batches')
      .first();

    if (!existing) {
      throw new NotFoundException(`Medicine with ID "${id}" not found`);
    }

    const batchNumber = dto.batchNumber.trim();
    const expiryDate = new Date(dto.expiryDate);
    const mfgDate = dto.mfgDate ? new Date(dto.mfgDate) : null;
    const quantity = Number(dto.quantity);

    // Single Source of Truth: update or create batch in MedicineBatch
    const existingBatches: MedicineBatchDbRow[] = extractBatches(existing);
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
    const existing = await this.prisma.medicine
      .where({ id, isDeleted: false })
      .first();

    if (!existing) {
      throw new NotFoundException(`Medicine with ID "${id}" not found`);
    }

    await this.prisma.medicine.where({ id }).update({ isDeleted: true });

    return {
      message: 'Medicine deleted successfully',
      id,
    };
  }

  async bulkCreate(
    items: BulkCreateMedicineItemDto[],
  ): Promise<BulkMedicineResultDto> {
    const successful: MedicineResponseDto[] = [];
    const errors: BulkRowErrorDto[] = [];

    // Pre-fetch non-deleted medicines to check for duplicates quickly
    const existingMedicines = await this.prisma.medicine
      .where({ isDeleted: false })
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

        const compositeKey = `${item.name.trim().toLowerCase()}__${item.strength.trim().toLowerCase()}`;
        if (existingKeySet.has(compositeKey)) {
          errors.push({
            row: rowNum,
            identifier: item.name,
            error: `Medicine "${item.name}" with strength "${item.strength}" already exists in catalogue`,
          });
          continue;
        }

        const initialStock = Number(item.initialStock) || 0;
        const defaultBatchNumber =
          item.batchNumber?.trim() ||
          generateDefaultBatchNumber(item.manufacturer);

        let expiryDate: Date | null = null;
        if (item.expiryDate?.trim()) {
          const parsed = new Date(item.expiryDate.trim());
          if (isNaN(parsed.getTime())) {
            errors.push({
              row: rowNum,
              identifier: item.name,
              error: `Invalid expiryDate "${item.expiryDate}"`,
            });
            continue;
          }
          expiryDate = parsed;
        } else if (initialStock > 0 || item.batchNumber) {
          const twoYearsLater = new Date();
          twoYearsLater.setFullYear(twoYearsLater.getFullYear() + 2);
          expiryDate = twoYearsLater;
        }

        const mfgDate = item.mfgDate?.trim()
          ? new Date(item.mfgDate.trim())
          : null;

        const createdMedicine = await this.prisma.medicine.create({
          name: item.name.trim(),
          genericName: item.genericName.trim(),
          strength: item.strength.trim(),
          dosageForm: item.dosageForm.trim(),
          manufacturer: item.manufacturer.trim(),
          category: item.category.trim(),
          sellingPrice: price,
          unit: item.unit.trim(),
          shelfLocation: item.shelfLocation?.trim() || null,
          minStockAlert:
            item.minStockAlert !== undefined &&
            !isNaN(Number(item.minStockAlert))
              ? Number(item.minStockAlert)
              : 20,
          isActive: item.isActive !== undefined ? Boolean(item.isActive) : true,
          isDeleted: false,
        });

        let createdBatch: MedicineBatchDbRow | null = null;
        if ((initialStock > 0 || item.batchNumber) && expiryDate) {
          createdBatch = await this.prisma.medicineBatch.create({
            medicineId: createdMedicine.id,
            batchNumber: defaultBatchNumber,
            expiryDate,
            mfgDate,
            stock: initialStock,
          });
        }

        existingKeySet.add(compositeKey);
        successful.push(
          this.mapMedicine(createdMedicine, createdBatch ? [createdBatch] : []),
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

    // Pre-fetch non-deleted medicines with batches
    const allMedicines = await this.prisma.medicine
      .where({ isDeleted: false })
      .include('batches')
      .all();

    // Map by ID and by lower-cased name for fast lookup
    const idMap = new Map<string, (typeof allMedicines)[0]>();
    const nameMap = new Map<string, (typeof allMedicines)[0]>();

    for (const m of allMedicines) {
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
        if (match) {
          newBatchStock = match.stock + quantity;
          await this.prisma.medicineBatch.where({ id: match.id }).update({
            stock: newBatchStock,
            expiryDate,
            ...(mfgDate ? { mfgDate } : {}),
          });
          match.stock = newBatchStock;
        } else {
          const createdBatch = await this.prisma.medicineBatch.create({
            medicineId: med.id,
            batchNumber,
            expiryDate,
            mfgDate,
            stock: quantity,
          });
          batches.push(createdBatch);
        }

        const totalMedicineStock = batches.reduce(
          (sum, b) => sum + Math.max(0, b.stock),
          0,
        );

        successful.push({
          medicineId: med.id,
          medicineName: med.name,
          batchNumber,
          quantityAdded: quantity,
          newBatchStock,
          totalMedicineStock,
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
