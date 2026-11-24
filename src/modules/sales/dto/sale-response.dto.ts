export class SaleItemResponseDto {
  id!: string;
  saleId!: string;
  medicineId!: string;
  name!: string;
  genericName!: string;
  strength!: string;
  dosageForm!: string;
  unit!: string;
  unitPrice!: number;
  quantity!: number;
  subtotal!: number;
  batchNumber?: string | null;
  expiryDate?: Date | null;
  createdAt!: Date;
}

export class SaleResponseDto {
  id!: string;
  invoiceNumber!: string;
  cashierId?: string | null;
  cashierName!: string;
  customerName?: string | null;
  customerPhone?: string | null;
  totalItems!: number;
  subtotal!: number;
  discountType!: string;
  discountValue!: number;
  discountAmount!: number;
  totalAmount!: number;
  paymentMethod!: string;
  amountReceived!: number;
  changeAmount!: number;
  dueAmount!: number;
  dueStatus!: string;
  notes?: string | null;
  status!: string;
  createdAt!: Date;
  updatedAt!: Date;
  items!: SaleItemResponseDto[];
}
