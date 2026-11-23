export interface MedicineDbRow {
  id: string;
  name: string;
  genericName: string;
  strength: string;
  dosageForm: string;
  manufacturer: string;
  category: string;
  sellingPrice: number;
  unit: string;
  shelfLocation?: string | null;
  minStockAlert: number;
  isActive: boolean;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface MedicineBatchDbRow {
  id: string;
  medicineId: string;
  batchNumber: string;
  expiryDate: Date;
  mfgDate?: Date | null;
  stock: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface MedicineWithBatches extends MedicineDbRow {
  batches?: MedicineBatchDbRow[];
}
