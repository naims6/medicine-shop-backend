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

    // Stock & Expiry filters derived directly from batches (Single Source of Truth)
    const now = new Date();
    const in90Days = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);

    if (query.stockFilter === 'out') {
      // Out of stock: find medicines with NO batch with stock > 0
      const inStockBatches = await this.prisma.medicineBatch
        .where((b) => b.stock.gt(0))
        .select('medicineId')
        .all();
      const inStockIds = Array.from(
        new Set(inStockBatches.map((b) => b.medicineId)),
      );
      dbQuery = dbQuery.where((m) => m.id.notIn(inStockIds));
    } else if (query.stockFilter === 'expiring') {
      // Medicines that have batches expiring within 90 days with remaining stock
      const expiringBatches = await this.prisma.medicineBatch
        .where((b, { fns }) =>
          fns.and(
            b.stock.gt(0),
            b.expiryDate.gte(now),
            b.expiryDate.lte(in90Days),
          ),
        )
        .select('medicineId')
        .all();
      const expiringIds = Array.from(
        new Set(expiringBatches.map((b) => b.medicineId)),
      );
      dbQuery = dbQuery.where((m) => m.id.in(expiringIds));
    } else if (query.stockFilter === 'expired') {
      // Medicines that have batches with remaining stock that already expired
      const expiredBatches = await this.prisma.medicineBatch
        .where((b, { fns }) => fns.and(b.stock.gt(0), b.expiryDate.lt(now)))
        .select('medicineId')
        .all();
      const expiredIds = Array.from(
        new Set(expiredBatches.map((b) => b.medicineId)),
      );
      dbQuery = dbQuery.where((m) => m.id.in(expiredIds));
    } else if (query.stockFilter === 'low') {
      // Low stock: sum of batches > 0 and <= minStockAlert
      const positiveBatches = await this.prisma.medicineBatch
        .where((b) => b.stock.gt(0))
        .select('medicineId', 'stock')
        .all();

      const stockMap = new Map<string, number>();
      for (const b of positiveBatches) {
        stockMap.set(b.medicineId, (stockMap.get(b.medicineId) || 0) + b.stock);
      }

      const candidateMeds = await this.prisma.medicine
        .where({ isDeleted: false, isActive: true })
        .select('id', 'minStockAlert')
        .all();

      const lowStockIds = candidateMeds
        .filter((m) => {
          const totalStock = stockMap.get(m.id) || 0;
          return totalStock > 0 && totalStock <= m.minStockAlert;
        })
        .map((m) => m.id);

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

  async getKpis(): Promise<MedicineKpiResponseDto> {
    const now = new Date();
    const in90Days = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);

    // Parallel aggregate queries in PostgreSQL
    const [
      totalCountResult,
      activeMedicines,
      positiveBatches,
      expiringBatches,
      expiredBatches,
    ] = await Promise.all([
      this.prisma.medicine
        .where({ isDeleted: false })
        .aggregate((a) => ({ count: a.count() })),
      this.prisma.medicine
        .where({ isDeleted: false, isActive: true })
        .select('id', 'minStockAlert')
        .all(),
      this.prisma.medicineBatch
        .where((b) => b.stock.gt(0))
        .select('medicineId', 'stock')
        .all(),
      this.prisma.medicineBatch
        .where((b, { fns }) =>
          fns.and(
            b.stock.gt(0),
            b.expiryDate.gte(now),
            b.expiryDate.lte(in90Days),
          ),
        )
        .select('medicineId')
        .all(),
      this.prisma.medicineBatch
        .where((b, { fns }) => fns.and(b.stock.gt(0), b.expiryDate.lt(now)))
        .select('medicineId')
        .all(),
    ]);

    // Compute stock per active medicine
    const stockMap = new Map<string, number>();
    for (const b of positiveBatches) {
      stockMap.set(b.medicineId, (stockMap.get(b.medicineId) || 0) + b.stock);
    }

    let lowStockCount = 0;
    let outOfStockCount = 0;

    for (const med of activeMedicines) {
      const stock = stockMap.get(med.id) || 0;
      if (stock <= 0) {
        outOfStockCount++;
      } else if (stock <= med.minStockAlert) {
        lowStockCount++;
      }
    }

    const expiringSoonCount = new Set(expiringBatches.map((b) => b.medicineId))
      .size;
    const expiredCount = new Set(expiredBatches.map((b) => b.medicineId)).size;

    return {
      totalCatalogue: Number(totalCountResult?.count || 0),
      lowStockCount,
      outOfStockCount,
      expiringSoonCount,
      expiredCount,
    };
  }

  async getMeta(): Promise<MedicineMetaResponseDto> {
    const medicines = await this.prisma.medicine
      .where({ isDeleted: false })
      .select('category', 'manufacturer', 'dosageForm')
      .all();

    const categories = Array.from(
      new Set(medicines.map((m) => m.category).filter(Boolean)),
    ).sort();

    const manufacturers = Array.from(
      new Set(medicines.map((m) => m.manufacturer).filter(Boolean)),
    ).sort();

    const dosageForms = Array.from(
      new Set(medicines.map((m) => m.dosageForm).filter(Boolean)),
    ).sort();

    return {
      categories,
      manufacturers,
      dosageForms,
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
