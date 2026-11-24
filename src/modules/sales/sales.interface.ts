export interface RawSaleItem {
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

export interface RawSaleWithItems {
  items?: RawSaleItem[];
}

export interface RawSale {
  id: string;
  invoiceNumber: string;
  cashierId?: string | null;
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

export interface MedicineInfo {
  id: string;
  name: string;
  genericName: string;
  strength: string;
  dosageForm: string;
  unit: string;
}
