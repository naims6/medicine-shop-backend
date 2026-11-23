import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createPaginationMeta } from '../../common/dto/pagination.dto.js';
import type { PaginatedResult } from '../../common/interfaces/api-response.interface.js';
import type { JwtPayload } from '../../common/interfaces/auth.interface.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CollectDueDto } from './dto/collect-due.dto.js';
import { CreateSaleDto } from './dto/create-sale.dto.js';
import { QuerySalesDto } from './dto/query-sales.dto.js';
import {
  SaleItemResponseDto,
  SaleResponseDto,
} from './dto/sale-response.dto.js';

interface RawBatch {
  id: string;
  medicineId: string;
  batchNumber: string;
  expiryDate: Date;
  mfgDate?: Date | null;
  stock: number;
}

interface RawSaleItem {
  id: string;
  saleId: string;
  medicineId: string;
  batchNumber?: string | null;
  expiryDate?: Date | null;
  unitPrice: number | string;
  quantity: number;
  subtotal: number | string;
  createdAt: Date;
  medicine?: {
    name: string;
    genericName: string;
    strength: string;
    dosageForm: string;
    unit: string;
  };
}

interface RawSale {
  id: string;
  invoiceNumber: string;
  cashierId?: number | null;
  cashierName: string;
  customerName?: string | null;
  customerPhone?: string | null;
  totalItems: number;
  subtotal: number | string;
  discountType: string;
  discountValue: number | string;
  discountAmount: number | string;
  totalAmount: number | string;
  paymentMethod: string;
  amountReceived: number | string;
  changeAmount: number | string;
  dueAmount: number | string;
  dueStatus: string;
  notes?: string | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  items?: RawSaleItem[];
}

@Injectable()
export class SalesService {
  constructor(private readonly prisma: PrismaService) {}

  private mapSale(sale: RawSale, items: RawSaleItem[] = []): SaleResponseDto {
    const mappedItems: SaleItemResponseDto[] = items.map((it) => ({
      id: it.id,
      saleId: it.saleId,
      medicineId: it.medicineId,
      name: it.medicine?.name || 'Medicine',
      genericName: it.medicine?.genericName || '',
      strength: it.medicine?.strength || '',
      dosageForm: it.medicine?.dosageForm || '',
      unit: it.medicine?.unit || 'Piece',
      unitPrice: Number(it.unitPrice),
      quantity: it.quantity,
      subtotal: Number(it.subtotal),
      batchNumber: it.batchNumber || null,
      expiryDate: it.expiryDate || null,
      createdAt: it.createdAt,
    }));

    return {
      id: sale.id,
      invoiceNumber: sale.invoiceNumber,
      cashierId: sale.cashierId ?? null,
      cashierName: sale.cashierName,
      customerName: sale.customerName ?? null,
      customerPhone: sale.customerPhone ?? null,
      totalItems: sale.totalItems,
      subtotal: Number(sale.subtotal),
      discountType: sale.discountType,
      discountValue: Number(sale.discountValue),
      discountAmount: Number(sale.discountAmount),
      totalAmount: Number(sale.totalAmount),
      paymentMethod: sale.paymentMethod,
      amountReceived: Number(sale.amountReceived),
      changeAmount: Number(sale.changeAmount),
      dueAmount: Number(sale.dueAmount),
      dueStatus: sale.dueStatus,
      notes: sale.notes ?? null,
      status: sale.status,
      createdAt: sale.createdAt,
      updatedAt: sale.updatedAt,
      items: mappedItems,
    };
  }

  async create(
    dto: CreateSaleDto,
    user?: JwtPayload,
  ): Promise<SaleResponseDto> {
    const now = new Date();
    const todayYear = now.getFullYear();
    const todayMonth = String(now.getMonth() + 1).padStart(2, '0');
    const todayDay = String(now.getDate()).padStart(2, '0');
    const datePrefix = `${todayYear}${todayMonth}${todayDay}`;

    // Generate unique sequential invoice number for today
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    );
    const countTodayResult = await this.prisma.sale
      .where((s) => s.createdAt.gte(startOfToday))
      .aggregate((agg) => ({ count: agg.count() }));

    const seq = String(Number(countTodayResult?.count || 0) + 1).padStart(
      4,
      '0',
    );
    const invoiceNumber = `INV-${datePrefix}-${seq}`;

    // Step 1: Validate medicines & stock availability
    let grossSubtotal = 0;
    const preparedItems: {
      medicineId: string;
      medicineName: string;
      unitPrice: number;
      quantity: number;
      subtotal: number;
      batchNumber: string | null;
      expiryDate: Date | null;
    }[] = [];

    for (const item of dto.items) {
      const med = await this.prisma.medicine
        .where({ id: item.medicineId })
        .include('batches')
        .first();

      if (!med) {
        throw new NotFoundException(
          `Medicine with ID "${item.medicineId}" not found`,
        );
      }

      if (!med.isActive) {
        throw new BadRequestException(
          `Medicine "${med.name}" is currently disabled`,
        );
      }

      const rawBatches: RawBatch[] = Array.isArray((med as any).batches)
        ? (med as any).batches
        : [];

      // Sort batches by expiryDate ascending (FEFO)
      const validBatches = rawBatches
        .filter((b) => b.stock > 0)
        .sort(
          (a, b) =>
            new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime(),
        );

      const totalStock = validBatches.reduce((sum, b) => sum + b.stock, 0);
      if (totalStock < item.quantity) {
        throw new BadRequestException(
          `Insufficient stock for "${med.name}". Available: ${totalStock}, Requested: ${item.quantity}`,
        );
      }

      // Deduct batches using FEFO
      let remainingToDeduct = item.quantity;
      let primaryBatchNumber: string | null = null;
      let primaryExpiryDate: Date | null = null;

      // If user specified a specific batchNumber, prioritize it
      if (item.batchNumber) {
        const preferredBatch = validBatches.find(
          (b) =>
            b.batchNumber.toLowerCase() === item.batchNumber!.toLowerCase(),
        );
        if (preferredBatch && preferredBatch.stock > 0) {
          const deductAmt = Math.min(preferredBatch.stock, remainingToDeduct);
          preferredBatch.stock -= deductAmt;
          remainingToDeduct -= deductAmt;
          primaryBatchNumber = preferredBatch.batchNumber;
          primaryExpiryDate = preferredBatch.expiryDate;

          await this.prisma.medicineBatch
            .where({ id: preferredBatch.id })
            .update({ stock: preferredBatch.stock });
        }
      }

      // Deduct remaining from earliest non-expired batches
      for (const b of validBatches) {
        if (remainingToDeduct <= 0) break;
        if (b.stock <= 0) continue;

        const deductAmt = Math.min(b.stock, remainingToDeduct);
        b.stock -= deductAmt;
        remainingToDeduct -= deductAmt;

        if (!primaryBatchNumber) {
          primaryBatchNumber = b.batchNumber;
          primaryExpiryDate = b.expiryDate;
        }

        await this.prisma.medicineBatch
          .where({ id: b.id })
          .update({ stock: b.stock });
      }

      const lineSubtotal = Number((item.unitPrice * item.quantity).toFixed(2));
      grossSubtotal += lineSubtotal;

      preparedItems.push({
        medicineId: med.id,
        medicineName: med.name,
        unitPrice: item.unitPrice,
        quantity: item.quantity,
        subtotal: lineSubtotal,
        batchNumber: primaryBatchNumber,
        expiryDate: primaryExpiryDate,
      });
    }

    // Step 2: Compute discounts & totals
    const discountType = dto.discountType || 'percentage';
    const discountValue = Number(dto.discountValue || 0);
    let discountAmount = 0;

    if (discountType === 'percentage') {
      discountAmount = Number(
        ((grossSubtotal * discountValue) / 100).toFixed(2),
      );
    } else {
      discountAmount = Math.min(grossSubtotal, discountValue);
    }

    const totalAmount = Math.max(
      0,
      Number((grossSubtotal - discountAmount).toFixed(2)),
    );
    const paymentMethod = dto.paymentMethod || 'Cash';
    const amountReceived = Number(dto.amountReceived || 0);

    let dueAmount = 0;
    let dueStatus = 'cleared';
    let changeAmount = 0;

    if (paymentMethod === 'Owing') {
      dueAmount = Math.max(
        0,
        Number((totalAmount - amountReceived).toFixed(2)),
      );
      dueStatus =
        dueAmount === 0
          ? 'cleared'
          : amountReceived > 0
            ? 'partially_paid'
            : 'unpaid';
      changeAmount = 0;
    } else {
      dueAmount = 0;
      dueStatus = 'cleared';
      changeAmount = Math.max(
        0,
        Number((amountReceived - totalAmount).toFixed(2)),
      );
    }

    const totalItems = preparedItems.reduce((acc, it) => acc + it.quantity, 0);

    // Step 3: Insert Sale record
    const createdSale = await this.prisma.sale.create({
      invoiceNumber,
      cashierId: user?.sub ? Number(user.sub) : null,
      cashierName: user?.name || 'Cashier',
      customerName: dto.customerName?.trim() || null,
      customerPhone: dto.customerPhone?.trim() || null,
      totalItems,
      subtotal: grossSubtotal.toFixed(2),
      discountType,
      discountValue: discountValue.toFixed(2),
      discountAmount: discountAmount.toFixed(2),
      totalAmount: totalAmount.toFixed(2),
      paymentMethod,
      amountReceived: amountReceived.toFixed(2),
      changeAmount: changeAmount.toFixed(2),
      dueAmount: dueAmount.toFixed(2),
      dueStatus,
      notes: dto.notes?.trim() || null,
      status: 'completed',
    });

    // Step 4: Insert SaleItem records
    const insertedItems: RawSaleItem[] = [];
    for (const it of preparedItems) {
      const createdItem = await this.prisma.saleItem.create({
        saleId: createdSale.id,
        medicineId: it.medicineId,
        batchNumber: it.batchNumber,
        expiryDate: it.expiryDate,
        unitPrice: it.unitPrice.toFixed(2),
        quantity: it.quantity,
        subtotal: it.subtotal.toFixed(2),
      });

      insertedItems.push({
        id: createdItem.id,
        saleId: createdItem.saleId,
        medicineId: createdItem.medicineId,
        batchNumber: createdItem.batchNumber,
        expiryDate: createdItem.expiryDate,
        unitPrice: createdItem.unitPrice,
        quantity: createdItem.quantity,
        subtotal: createdItem.subtotal,
        createdAt: createdItem.createdAt,
        medicine: {
          name: it.medicineName,
          genericName: '',
          strength: '',
          dosageForm: '',
          unit: 'Piece',
        },
      });
    }

    return this.mapSale(createdSale as unknown as RawSale, insertedItems);
  }

  async collectDue(
    saleId: string,
    dto: CollectDueDto,
  ): Promise<SaleResponseDto> {
    const sale = await this.prisma.sale
      .where({ id: saleId })
      .include('items')
      .first();

    if (!sale) {
      throw new NotFoundException(`Sale with ID "${saleId}" not found`);
    }

    const currentDue = Number(sale.dueAmount);
    if (currentDue <= 0) {
      throw new BadRequestException(
        'This invoice has no outstanding due amount',
      );
    }

    const payAmount = Math.max(0, Number(dto.paymentAmount));
    if (payAmount <= 0) {
      throw new BadRequestException('Payment amount must be greater than 0');
    }

    const currentReceived = Number(sale.amountReceived);
    const newAmountReceived = Number((currentReceived + payAmount).toFixed(2));
    const newDueAmount = Math.max(
      0,
      Number((Number(sale.totalAmount) - newAmountReceived).toFixed(2)),
    );
    const isFullyPaid = newDueAmount <= 0;
    const dueStatus = isFullyPaid ? 'cleared' : 'partially_paid';

    const timestamp = new Date().toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const paymentLog = isFullyPaid
      ? `[Due settled: ৳${payAmount.toFixed(2)} paid on ${timestamp}. Fully cleared]`
      : `[Partial payment: ৳${payAmount.toFixed(2)} paid on ${timestamp}. Remaining due: ৳${newDueAmount.toFixed(2)}]`;

    const updatedNotes = sale.notes
      ? `${sale.notes} | ${paymentLog}`
      : paymentLog;

    await this.prisma.sale.where({ id: saleId }).update({
      amountReceived: (isFullyPaid
        ? Number(sale.totalAmount)
        : newAmountReceived
      ).toFixed(2),
      dueAmount: (isFullyPaid ? 0 : newDueAmount).toFixed(2),
      dueStatus,
      paymentMethod: isFullyPaid ? 'Cash' : 'Owing',
      notes: dto.notes ? `${updatedNotes} (${dto.notes.trim()})` : updatedNotes,
    });

    return this.getById(saleId);
  }

  async getAll(
    query: QuerySalesDto,
  ): Promise<PaginatedResult<SaleResponseDto>> {
    const page = Number(query.page) > 0 ? Number(query.page) : 1;
    const limit = Number(query.limit) > 0 ? Number(query.limit) : 10;
    const skip = (page - 1) * limit;

    let dbQuery = this.prisma.sale.where({});

    if (query.paymentMethod && query.paymentMethod !== 'All') {
      dbQuery = dbQuery.where({ paymentMethod: query.paymentMethod });
    }

    if (query.dueStatus && query.dueStatus !== 'All') {
      dbQuery = dbQuery.where({ dueStatus: query.dueStatus });
    }

    if (query.startDate) {
      const start = new Date(query.startDate);
      dbQuery = dbQuery.where((s) => s.createdAt.gte(start));
    }

    if (query.endDate) {
      const end = new Date(`${query.endDate}T23:59:59.999Z`);
      dbQuery = dbQuery.where((s) => s.createdAt.lte(end));
    }

    if (query.query && query.query.trim()) {
      const q = query.query.trim();
      dbQuery = dbQuery.where((s, { fns }) =>
        fns.or(
          s.invoiceNumber.ilike(`%${q}%`),
          s.cashierName.ilike(`%${q}%`),
          s.customerName.ilike(`%${q}%`),
          s.customerPhone.ilike(`%${q}%`),
        ),
      );
    }

    const orderedQuery = dbQuery.orderBy((s) => s.createdAt.desc());

    const [totalResult, rawSales] = await Promise.all([
      dbQuery.aggregate((agg) => ({ count: agg.count() })),
      orderedQuery.limit(limit).offset(skip).include('items').all(),
    ]);

    const total = Number(totalResult?.count || 0);

    // Fetch medicine details for items
    const medicineIds = new Set<string>();
    for (const s of rawSales) {
      const items: RawSaleItem[] = Array.isArray((s as any).items)
        ? (s as any).items
        : [];
      for (const it of items) {
        medicineIds.add(it.medicineId);
      }
    }

    const medicines =
      medicineIds.size > 0
        ? await this.prisma.medicine
            .where((m) => m.id.in(Array.from(medicineIds)))
            .all()
        : [];

    const medMap = new Map<string, any>();
    for (const m of medicines) {
      medMap.set(m.id, m);
    }

    const data = rawSales.map((s) => {
      const items: RawSaleItem[] = Array.isArray((s as any).items)
        ? (s as any).items
        : [];
      const populatedItems = items.map((it) => ({
        ...it,
        medicine: medMap.get(it.medicineId),
      }));
      return this.mapSale(s as unknown as RawSale, populatedItems);
    });

    return {
      data,
      meta: createPaginationMeta(total, page, limit),
    };
  }

  async getById(id: string): Promise<SaleResponseDto> {
    const sale = await this.prisma.sale
      .where((s, { fns }) => fns.or(s.id.eq(id), s.invoiceNumber.eq(id)))
      .include('items')
      .first();

    if (!sale) {
      throw new NotFoundException(`Sale with ID or Invoice "${id}" not found`);
    }

    const items: RawSaleItem[] = Array.isArray((sale as any).items)
      ? (sale as any).items
      : [];

    const medicineIds = Array.from(new Set(items.map((i) => i.medicineId)));
    const medicines =
      medicineIds.length > 0
        ? await this.prisma.medicine.where((m) => m.id.in(medicineIds)).all()
        : [];

    const medMap = new Map<string, any>();
    for (const m of medicines) {
      medMap.set(m.id, m);
    }

    const populatedItems = items.map((it) => ({
      ...it,
      medicine: medMap.get(it.medicineId),
    }));

    return this.mapSale(sale as unknown as RawSale, populatedItems);
  }
}
