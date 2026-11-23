import { Injectable, NotFoundException } from '@nestjs/common';
import { createPaginationMeta } from '../../common/dto/pagination.dto.js';
import type { PaginatedResult } from '../../common/interfaces/api-response.interface.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CreateMedicineDto } from './dto/create-medicine.dto.js';
import {
  MedicineBatchResponseDto,
  MedicineResponseDto,
} from './dto/medicine-response.dto.js';
import { MedicineKpiResponseDto } from './dto/medicine-kpi-response.dto.js';
import { MedicineMetaResponseDto } from './dto/medicine-meta-response.dto.js';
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

const STANDARD_DOSAGE_FORMS = [
  'Tablet',
  'Capsule',
  'Syrup',
  'Suspension',
  'Injection',
  'Eye Drops',
  'Cream',
  'Inhaler',
  'Chewable Tablet',
  'Suppository',
];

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
      mfgDate: batch.mfgDate,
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

  async getAll(
    query: QueryMedicinesDto,
  ): Promise<PaginatedResult<MedicineResponseDto>> {
    const page = Number(query.page) > 0 ? Number(query.page) : 1;
    const limit = Number(query.limit) > 0 ? Number(query.limit) : 10;
    const skip = (page - 1) * limit;

    let dbQuery = this.prisma.medicine.where({ isDeleted: false });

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
      const isActive = query.status.toLowerCase() === 'active';
      dbQuery = dbQuery.where({ isActive });
    }

    if (query.search && query.search.trim()) {
      const term = `%${query.search.trim().toLowerCase()}%`;
      dbQuery = dbQuery.where((m, { fns }) =>
        fns.or(
          m.name.ilike(term),
          m.genericName.ilike(term),
          m.strength.ilike(term),
          m.manufacturer.ilike(term),
        ),
      );
    }

    // Apply sorting
    const isAsc = (query.sortOrder || 'desc').toLowerCase() === 'asc';
    const sortBy = query.sortBy || 'createdAt';

    if (sortBy === 'name') {
      dbQuery = isAsc
        ? dbQuery.orderBy((m) => m.name.asc())
        : dbQuery.orderBy((m) => m.name.desc());
    } else if (sortBy === 'sellingPrice') {
      dbQuery = isAsc
        ? dbQuery.orderBy((m) => m.sellingPrice.asc())
        : dbQuery.orderBy((m) => m.sellingPrice.desc());
    } else if (sortBy === 'createdAt') {
      dbQuery = isAsc
        ? dbQuery.orderBy((m) => m.createdAt.asc())
        : dbQuery.orderBy((m) => m.createdAt.desc());
    }

    // Include batches to compute live stock and expiry
    const allMatching = await dbQuery.include('batches').all();

    // Map each item with computed stock
    let items = allMatching.map((m) =>
      this.mapMedicine(m as unknown as MedicineDbRow, extractBatches(m)),
    );

    // Filter by batchNumber search if applicable
    if (query.search && query.search.trim()) {
      const term = query.search.trim().toLowerCase();
      items = items.filter(
        (m) =>
          m.name.toLowerCase().includes(term) ||
          m.genericName.toLowerCase().includes(term) ||
          m.strength.toLowerCase().includes(term) ||
          m.manufacturer.toLowerCase().includes(term) ||
          m.batches.some((b) => b.batchNumber.toLowerCase().includes(term)),
      );
    }

    // Stock & Expiry filter
    const now = new Date();
    const in90Days = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);

    if (query.stockFilter === 'low') {
      items = items.filter(
        (m) => m.currentStock > 0 && m.currentStock <= m.minStockAlert,
      );
    } else if (query.stockFilter === 'out') {
      items = items.filter((m) => m.currentStock <= 0);
    } else if (query.stockFilter === 'expiring') {
      items = items.filter((m) =>
        m.batches.some((b) => {
          const exp = new Date(b.expiryDate);
          return b.stock > 0 && exp >= now && exp <= in90Days;
        }),
      );
    } else if (query.stockFilter === 'expired') {
      items = items.filter((m) =>
        m.batches.some((b) => {
          const exp = new Date(b.expiryDate);
          return b.stock > 0 && exp < now;
        }),
      );
    }

    // Sort by currentStock if requested
    if (sortBy === 'currentStock') {
      items.sort((a, b) =>
        isAsc
          ? a.currentStock - b.currentStock
          : b.currentStock - a.currentStock,
      );
    }

    const total = items.length;
    const paginatedItems = items.slice(skip, skip + limit);

    return {
      data: paginatedItems,
      meta: createPaginationMeta(total, page, limit),
    };
  }

  async getKpis(): Promise<MedicineKpiResponseDto> {
    const medicines = await this.prisma.medicine
      .where({ isDeleted: false })
      .include('batches')
      .all();

    const now = new Date();
    const in90Days = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);

    let lowStockCount = 0;
    let outOfStockCount = 0;
    let expiringSoonCount = 0;
    let expiredCount = 0;

    for (const med of medicines) {
      if (!med.isActive) continue;

      const batches = extractBatches(med);
      const currentStock = batches.reduce(
        (sum: number, b: MedicineBatchDbRow) => sum + Math.max(0, b.stock),
        0,
      );

      if (currentStock <= 0) {
        outOfStockCount++;
      } else if (currentStock <= med.minStockAlert) {
        lowStockCount++;
      }

      const hasExpiringBatch = batches.some((b: MedicineBatchDbRow) => {
        const exp = new Date(b.expiryDate);
        return b.stock > 0 && exp >= now && exp <= in90Days;
      });

      const hasExpiredBatch = batches.some((b: MedicineBatchDbRow) => {
        const exp = new Date(b.expiryDate);
        return b.stock > 0 && exp < now;
      });

      if (hasExpiringBatch) expiringSoonCount++;
      if (hasExpiredBatch) expiredCount++;
    }

    return {
      totalCatalogue: medicines.length,
      lowStockCount,
      outOfStockCount,
      expiringSoonCount,
      expiredCount,
    };
  }

  async getMeta(): Promise<MedicineMetaResponseDto> {
    const medicines = await this.prisma.medicine
      .where({ isDeleted: false })
      .all();

    const categories = Array.from(
      new Set(medicines.map((m) => m.category).filter(Boolean)),
    ).sort();

    const manufacturers = Array.from(
      new Set(medicines.map((m) => m.manufacturer).filter(Boolean)),
    ).sort();

    return {
      categories,
      manufacturers,
      dosageForms: STANDARD_DOSAGE_FORMS,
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

    // 1. Create Medicine record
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

    // Check if batch with this batchNumber already exists for this medicine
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
}
