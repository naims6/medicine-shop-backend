import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { Role, UserStatus } from './common/types/index.js';
import { createDbClient } from './prisma/db.js';

const initialSeedMedicines = [
  {
    name: 'Napa Extra',
    genericName: 'Paracetamol + Caffeine',
    strength: '500mg + 65mg',
    dosageForm: 'Tablet',
    manufacturer: 'Beximco Pharmaceuticals Ltd.',
    category: 'Analgesic & Antipyretic',
    sellingPrice: 3.0,
    unit: 'Piece',
    isActive: true,
    shelfLocation: 'Rack A-01',
    minStockAlert: 50,
    batches: [
      {
        batchNumber: 'BX-2508',
        expiryDate: new Date('2027-08-31'),
        stock: 200,
      },
      {
        batchNumber: 'BX-2601',
        expiryDate: new Date('2028-02-28'),
        stock: 150,
      },
    ],
  },
  {
    name: 'Napa 500',
    genericName: 'Paracetamol',
    strength: '500mg',
    dosageForm: 'Tablet',
    manufacturer: 'Beximco Pharmaceuticals Ltd.',
    category: 'Analgesic & Antipyretic',
    sellingPrice: 1.5,
    unit: 'Piece',
    isActive: true,
    shelfLocation: 'Rack A-01',
    minStockAlert: 50,
    batches: [
      {
        batchNumber: 'BX-2509',
        expiryDate: new Date('2027-09-30'),
        stock: 420,
      },
    ],
  },
  {
    name: 'Napa Rapid',
    genericName: 'Paracetamol Actizorb',
    strength: '500mg',
    dosageForm: 'Tablet',
    manufacturer: 'Beximco Pharmaceuticals Ltd.',
    category: 'Analgesic & Antipyretic',
    sellingPrice: 2.5,
    unit: 'Piece',
    isActive: true,
    shelfLocation: 'Rack A-02',
    minStockAlert: 30,
    batches: [
      { batchNumber: 'BX-2412', expiryDate: new Date('2026-12-30'), stock: 18 },
    ],
  },
  {
    name: 'Ace Plus',
    genericName: 'Paracetamol + Caffeine',
    strength: '500mg + 65mg',
    dosageForm: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    category: 'Analgesic & Antipyretic',
    sellingPrice: 3.0,
    unit: 'Piece',
    isActive: true,
    shelfLocation: 'Rack A-03',
    minStockAlert: 40,
    batches: [
      {
        batchNumber: 'SQ-3301',
        expiryDate: new Date('2027-11-30'),
        stock: 280,
      },
    ],
  },
  {
    name: 'Maxpro 20',
    genericName: 'Esomeprazole Magnesium',
    strength: '20mg',
    dosageForm: 'Capsule',
    manufacturer: 'Renata Limited',
    category: 'Anti-ulcerant',
    sellingPrice: 7.0,
    unit: 'Piece',
    isActive: true,
    shelfLocation: 'Rack B-01',
    minStockAlert: 40,
    batches: [
      {
        batchNumber: 'REN-701',
        expiryDate: new Date('2027-12-31'),
        stock: 160,
      },
      { batchNumber: 'REN-802', expiryDate: new Date('2028-05-31'), stock: 80 },
    ],
  },
  {
    name: 'Seclo 20',
    genericName: 'Omeprazole',
    strength: '20mg',
    dosageForm: 'Capsule',
    manufacturer: 'Square Pharmaceuticals PLC',
    category: 'Anti-ulcerant',
    sellingPrice: 6.0,
    unit: 'Piece',
    isActive: true,
    shelfLocation: 'Rack B-02',
    minStockAlert: 35,
    batches: [
      { batchNumber: 'SQ-812', expiryDate: new Date('2027-10-31'), stock: 175 },
    ],
  },
];

async function seed() {
  const db = createDbClient();
  const User = db.orm.public.User;
  const Medicine = db.orm.public.Medicine;
  const MedicineBatch = db.orm.public.MedicineBatch;

  const adminEmail = 'admin@shodesh.com';
  const adminPassword = 'Admin@123';
  const adminName = 'Admin';

  console.log('🌱 Seeding admin user...');

  const existingAdmin = await User.where({ email: adminEmail }).first();
  const hashedPassword = await bcrypt.hash(adminPassword, 10);

  if (existingAdmin && existingAdmin.isDeleted) {
    await User.where({ id: existingAdmin.id }).update({
      name: adminName,
      password: hashedPassword,
      role: Role.ADMIN,
      status: UserStatus.ACTIVE,
      isDeleted: false,
    });
    console.log(`✅ Admin user restored and updated (${adminEmail})`);
  } else if (!existingAdmin) {
    await User.create({
      name: adminName,
      email: adminEmail,
      password: hashedPassword,
      role: Role.ADMIN,
      status: UserStatus.ACTIVE,
      isDeleted: false,
    });
    console.log(`✅ Admin user created successfully (${adminEmail})`);
  } else {
    console.log(`ℹ️  Admin user already exists (${adminEmail}).`);
  }

  // Seed Medicines if none exist
  console.log('🌱 Checking medicines catalog...');
  const existingMedCount = await Medicine.where({ isDeleted: false }).first();

  if (!existingMedCount) {
    console.log('🌱 Seeding initial medicines and batches...');
    for (const item of initialSeedMedicines) {
      const createdMed = await Medicine.create({
        name: item.name,
        genericName: item.genericName,
        strength: item.strength,
        dosageForm: item.dosageForm,
        manufacturer: item.manufacturer,
        category: item.category,
        sellingPrice: item.sellingPrice,
        unit: item.unit,
        shelfLocation: item.shelfLocation,
        minStockAlert: item.minStockAlert,
        isActive: item.isActive,
        isDeleted: false,
      });

      for (const b of item.batches) {
        await MedicineBatch.create({
          medicineId: createdMed.id,
          batchNumber: b.batchNumber,
          expiryDate: b.expiryDate,
          stock: b.stock,
        });
      }
      console.log(`   + Added ${item.name} (${createdMed.id})`);
    }
    console.log('✅ Initial medicines seeded successfully!');
  } else {
    console.log(
      'ℹ️  Medicines catalog already has records. Skipping medicine seed.',
    );
  }

  process.exit(0);
}

seed().catch((error) => {
  console.error('❌ Seed failed:', error);
  process.exit(1);
});
