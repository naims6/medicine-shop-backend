import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createPaginationMeta } from '../../common/dto/pagination.dto.js';
import type { PaginatedResult } from '../../common/interfaces/api-response.interface.js';
import type { JwtPayload } from '../../common/interfaces/auth.interface.js';
import {
  DueStatus,
  PaymentMethod,
  SaleStatus,
  DiscountType,
} from '../../common/types/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CollectDueDto } from './dto/collect-due.dto.js';
import { CreateSaleDto } from './dto/create-sale.dto.js';
import { QuerySalesDto } from './dto/query-sales.dto.js';
import {
  SaleItemResponseDto,
  SaleResponseDto,
} from './dto/sale-response.dto.js';
import {
  MedicineInfo,
  RawSale,
  RawSaleItem,
  RawSaleWithItems,
} from './sales.interface.js';

// interface RawSaleItem {
//   id: string;
//   saleId: string;
//   medicineId: string;
//   batchNumber?: string | null;
//   expiryDate?: Date | null;
//   unitPrice: number | string;
//   quantity: number;
//   subtotal: number | string;
//   createdAt: Date;
//   medicine?: {
//     name: string;
//     genericName: string;
//     strength: string;
//     dosageForm: string;
//     unit: string;
//   };
// }

// interface RawSaleWithItems {
//   items?: RawSaleItem[];
// }

// interface RawSale {
//   id: string;
//   invoiceNumber: string;
//   cashierId?: number | null;
//   cashierName: string;
//   customerName?: string | null;
//   customerPhone?: string | null;
//   totalItems: number;
//   subtotal: number | string;
//   discountType: string;
//   discountValue: number | string;
//   discountAmount: number | string;
//   totalAmount: number | string;
//   paymentMethod: string;
//   amountReceived: number | string;
//   changeAmount: number | string;
//   dueAmount: number | string;
//   dueStatus: string;
//   notes?: string | null;
//   status: string;
//   createdAt: Date;
//   updatedAt: Date;
//   items?: RawSaleItem[];
// }

// interface MedicineInfo {
//   id: string;
//   name: string;
//   genericName: string;
//   strength: string;
//   dosageForm: string;
//   unit: string;
// }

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

    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      0,
      0,
      0,
      0,
    );

    // Entire checkout runs inside a database transaction to ensure atomicity
    return await this.prisma.client.transaction(async (tx) => {
      // Generate unique invoice number with collision avoidance
      const countTodayResult = await tx.orm.public.Sale.where((s) =>
        s.createdAt.gte(startOfToday),
      ).aggregate((agg) => ({ count: agg.count() }));

      const seq = String(Number(countTodayResult?.count || 0) + 1).padStart(
        4,
        '0',
      );
      let invoiceNumber = `INV-${datePrefix}-${seq}`;

      const existingInvoice = await tx.orm.public.Sale.first({ invoiceNumber });
      if (existingInvoice) {
        const timePart = String(Date.now()).slice(-4);
        invoiceNumber = `INV-${datePrefix}-${seq}-${timePart}`;
      }

      // Step 1: Validate medicines & allocate stock using FEFO with row locks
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
        const med = await tx.orm.public.Medicine.where({
          id: item.medicineId,
        }).first();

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

        // Lock batch rows for update to prevent concurrent overselling race conditions
        const rawBatches = await tx.orm.public.MedicineBatch.where({
          medicineId: med.id,
        })
          .forUpdate()
          .all();

        // Sort batches by expiryDate ascending (FEFO)
        const validBatches = rawBatches
          .filter((b) => b.stock > 0)
          .sort(
            (a, b) =>
              new Date(a.expiryDate).getTime() -
              new Date(b.expiryDate).getTime(),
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

        // If user specified a preferred batchNumber, prioritize it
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

            await tx.orm.public.MedicineBatch.where({
              id: preferredBatch.id,
            }).update({ stock: preferredBatch.stock });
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

          await tx.orm.public.MedicineBatch.where({ id: b.id }).update({
            stock: b.stock,
          });
        }

        const lineSubtotal = Number(
          (item.unitPrice * item.quantity).toFixed(2),
        );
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
      const discountType =
        (dto.discountType as DiscountType) || DiscountType.PERCENTAGE;
      const discountValue = Number(dto.discountValue || 0);
      let discountAmount = 0;

      if (discountType === DiscountType.PERCENTAGE) {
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
      const paymentMethod =
        (dto.paymentMethod as PaymentMethod) || PaymentMethod.CASH;
      const amountReceived = Number(dto.amountReceived || 0);

      let dueAmount = 0;
      let dueStatus: DueStatus = DueStatus.CLEARED;
      let changeAmount = 0;

      if (paymentMethod === PaymentMethod.OWING) {
        dueAmount = Math.max(
          0,
          Number((totalAmount - amountReceived).toFixed(2)),
        );
        dueStatus =
          dueAmount === 0
            ? DueStatus.CLEARED
            : amountReceived > 0
              ? DueStatus.PARTIALLY_PAID
              : DueStatus.UNPAID;
        changeAmount = 0;
      } else {
        dueAmount = 0;
        dueStatus = DueStatus.CLEARED;
        changeAmount = Math.max(
          0,
          Number((amountReceived - totalAmount).toFixed(2)),
        );
      }

      const totalItems = preparedItems.reduce(
        (acc, it) => acc + it.quantity,
        0,
      );

      // Step 3: Insert Sale record inside transaction
      const createdSale = await tx.orm.public.Sale.create({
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
        status: SaleStatus.COMPLETED,
      });

      // Step 4: Insert SaleItem records inside transaction
      const insertedItems: RawSaleItem[] = [];
      for (const it of preparedItems) {
        const createdItem = await tx.orm.public.SaleItem.create({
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
      return this.mapSale(createdSale, insertedItems);
    });
  }

  async collectDue(
    saleId: string,
    dto: CollectDueDto,
  ): Promise<SaleResponseDto> {
    return await this.prisma.client.transaction(async (tx) => {
      const sale = await tx.orm.public.Sale.where({ id: saleId })
        .forUpdate()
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
      const newAmountReceived = Number(
        (currentReceived + payAmount).toFixed(2),
      );
      const newDueAmount = Math.max(
        0,
        Number((Number(sale.totalAmount) - newAmountReceived).toFixed(2)),
      );
      const isFullyPaid = newDueAmount <= 0;
      const dueStatus: DueStatus = isFullyPaid
        ? DueStatus.CLEARED
        : DueStatus.PARTIALLY_PAID;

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

      await tx.orm.public.Sale.where({ id: saleId }).update({
        amountReceived: (isFullyPaid
          ? Number(sale.totalAmount)
          : newAmountReceived
        ).toFixed(2),
        dueAmount: (isFullyPaid ? 0 : newDueAmount).toFixed(2),
        dueStatus,
        paymentMethod: isFullyPaid ? PaymentMethod.CASH : PaymentMethod.OWING,
        notes: dto.notes
          ? `${updatedNotes} (${dto.notes.trim()})`
          : updatedNotes,
      });

      return this.getById(saleId, tx);
    });
  }

  async getAll(
    query: QuerySalesDto,
  ): Promise<PaginatedResult<SaleResponseDto>> {
    const page = Number(query.page) > 0 ? Number(query.page) : 1;
    const limit = Number(query.limit) > 0 ? Number(query.limit) : 10;
    const skip = (page - 1) * limit;

    let dbQuery = this.prisma.sale.where({});

    if (query.paymentMethod && query.paymentMethod !== 'All') {
      dbQuery = dbQuery.where({
        paymentMethod: query.paymentMethod,
      });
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
          s.invoiceNumber.ilike(`${q}%`),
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

    // Fetch medicine details for items in a single query
    const medicineIds = new Set<string>();
    for (const s of rawSales) {
      const saleWithItems = s as RawSaleWithItems;
      const items: RawSaleItem[] = Array.isArray(saleWithItems.items)
        ? saleWithItems.items
        : [];
      for (const it of items) {
        medicineIds.add(it.medicineId);
      }
    }

    const medicines: MedicineInfo[] =
      medicineIds.size > 0
        ? await this.prisma.medicine
            .where((m) => m.id.in(Array.from(medicineIds)))
            .all()
        : [];

    const medMap = new Map<string, MedicineInfo>();
    for (const m of medicines) {
      medMap.set(m.id, m);
    }

    const data = rawSales.map((s) => {
      const saleWithItems = s as unknown as RawSaleWithItems;
      const items: RawSaleItem[] = Array.isArray(saleWithItems.items)
        ? saleWithItems.items
        : [];
      const populatedItems = items.map((it) => ({
        ...it,
        medicine: medMap.get(it.medicineId),
      }));
      return this.mapSale(s, populatedItems);
    });

    return {
      data,
      meta: createPaginationMeta(total, page, limit),
    };
  }

  async getById(id: string, customTx?: any): Promise<SaleResponseDto> {
    const saleOrm: typeof this.prisma.sale = customTx
      ? customTx.orm.public.Sale
      : this.prisma.sale;
    const medOrm: typeof this.prisma.medicine = customTx
      ? customTx.orm.public.Medicine
      : this.prisma.medicine;

    const rawResult = await saleOrm
      .where((s, { fns }) => fns.or(s.id.eq(id), s.invoiceNumber.eq(id)))
      .include('items')
      .first();

    if (!rawResult) {
      throw new NotFoundException(`Sale with ID or Invoice "${id}" not found`);
    }

    const sale = rawResult as unknown as RawSale;
    const saleWithItems = rawResult as unknown as RawSaleWithItems;
    const items: RawSaleItem[] = Array.isArray(saleWithItems.items)
      ? saleWithItems.items
      : [];

    const medicineIds = Array.from(new Set(items.map((i) => i.medicineId)));
    const medicines: MedicineInfo[] =
      medicineIds.length > 0
        ? await medOrm.where((m) => m.id.in(medicineIds)).all()
        : [];

    const medMap = new Map<string, MedicineInfo>();
    for (const m of medicines) {
      medMap.set(m.id, m);
    }

    const populatedItems = items.map((it) => ({
      ...it,
      medicine: medMap.get(it.medicineId),
    }));

    return this.mapSale(sale, populatedItems);
  }
}
