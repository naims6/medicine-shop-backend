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
  createdAt!: Date;
  updatedAt!: Date;
  batches!: MedicineBatchResponseDto[];
}

export class MedicineDetailResponseDto extends MedicineResponseDto {}

export class MedicineListItemDto {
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
  earliestExpiryDate?: Date | null;
  totalBatchesCount!: number;
  createdAt!: Date;
  updatedAt!: Date;
}

export class MedicineBatchSummaryDto {
  id!: string;
  batchNumber!: string;
  expiryDate!: Date;
  mfgDate?: Date | null;
  stock!: number;
}

export class MedicineSearchResultDto {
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
  earliestExpiryDate?: Date | null;
  batches!: MedicineBatchSummaryDto[];
}

export class DeleteMedicineResponseDto {
  message!: string;
  id!: string;
}

export class DeleteMedicineBatchResponseDto {
  message!: string;
  batchId!: string;
  medicineId!: string;
}
