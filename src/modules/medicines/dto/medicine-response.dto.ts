export class MedicineBatchResponseDto {
  id!: string;
  medicineId!: string;
  batchNumber!: string;
  expiryDate!: Date;
  mfgDate?: Date | null;
  stock!: number;
  createdAt!: Date;
  updatedAt!: Date;
}

export class MedicineResponseDto {
  id!: string;
  name!: string;
  genericName!: string;
  strength!: string;
  dosageForm!: string;
  manufacturer!: string;
  category!: string;
  sellingPrice!: number;
  unit!: string;
  shelfLocation?: string | null;
  currentStock!: number;
  minStockAlert!: number;
  isActive!: boolean;
  isDeleted!: boolean;
  createdAt!: Date;
  updatedAt!: Date;
  batches!: MedicineBatchResponseDto[];
}

export class DeleteMedicineResponseDto {
  message!: string;
  id!: string;
}
