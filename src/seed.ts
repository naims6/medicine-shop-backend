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
  const existingMedCount = await Medicine.first();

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
        sellingPrice: item.sellingPrice.toFixed(2),
        unit: item.unit,
        shelfLocation: item.shelfLocation,
        minStockAlert: item.minStockAlert,
        isActive: item.isActive,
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

  // Seed initial sample sales if none exist
  console.log('🌱 Checking sales records...');
  const Sale = db.orm.public.Sale;
  const SaleItem = db.orm.public.SaleItem;
  const existingSale = await Sale.first();

  if (!existingSale) {
    console.log('🌱 Seeding initial sample sales across past dates...');
    const allMeds = await Medicine.include('batches').all();

    if (allMeds.length > 0) {
      const now = new Date();
      const sampleOffsets = [
        {
          daysAgo: 0,
          count: 3,
          total: 350,
          due: 0,
          method: 'Cash',
          name: 'Karim Ahmed',
        },
        {
          daysAgo: 1,
          count: 2,
          total: 520,
          due: 0,
          method: 'Cash',
          name: 'Dr. Shahin',
        },
        {
          daysAgo: 2,
          count: 4,
          total: 840,
          due: 150,
          method: 'Owing',
          name: 'Tanvir Hossain',
        },
        {
          daysAgo: 3,
          count: 2,
          total: 410,
          due: 0,
          method: 'Cash',
          name: 'Walk-in',
        },
        {
          daysAgo: 5,
          count: 3,
          total: 680,
          due: 0,
          method: 'Cash',
          name: 'Nabila Begum',
        },
        {
          daysAgo: 6,
          count: 2,
          total: 290,
          due: 90,
          method: 'Owing',
          name: 'Al-Amin',
        },
        {
          daysAgo: 10,
          count: 5,
          total: 1100,
          due: 0,
          method: 'Cash',
          name: 'Shamsul Huq',
        },
        {
          daysAgo: 15,
          count: 3,
          total: 750,
          due: 0,
          method: 'Cash',
          name: 'Fatima Akter',
        },
        {
          daysAgo: 20,
          count: 4,
          total: 980,
          due: 200,
          method: 'Owing',
          name: 'Kamal Pasha',
        },
        {
          daysAgo: 25,
          count: 3,
          total: 620,
          due: 0,
          method: 'Cash',
          name: 'Walk-in',
        },
        {
          daysAgo: 35,
          count: 6,
          total: 1450,
          due: 0,
          method: 'Cash',
          name: 'Haji Aslam',
        },
        {
          daysAgo: 45,
          count: 4,
          total: 890,
          due: 0,
          method: 'Cash',
          name: 'Habibullah',
        },
      ];

      for (let i = 0; i < sampleOffsets.length; i++) {
        const item = sampleOffsets[i];
        const sDate = new Date(
          now.getTime() - item.daysAgo * 24 * 60 * 60 * 1000,
        );
        const y = sDate.getFullYear();
        const m = String(sDate.getMonth() + 1).padStart(2, '0');
        const d = String(sDate.getDate()).padStart(2, '0');
        const seq = String(i + 1).padStart(4, '0');
        const inv = `INV-${y}${m}${d}-${seq}`;

        const med = allMeds[i % allMeds.length];
        const isOwing = item.method === 'Owing';
        const dueAmt = item.due;
        const amtRecv = isOwing ? item.total - dueAmt : item.total;

        const createdSale = await Sale.create({
          invoiceNumber: inv,
          cashierName: 'Admin Cashier',
          customerName: item.name,
          customerPhone: '01711' + String(100000 + i),
          totalItems: item.count,
          subtotal: item.total.toFixed(2),
          discountType: 'percentage',
          discountValue: '0.00',
          discountAmount: '0.00',
          totalAmount: item.total.toFixed(2),
          paymentMethod: item.method as 'Cash' | 'Card' | 'Mobile' | 'Owing',
          amountReceived: amtRecv.toFixed(2),
          changeAmount: '0.00',
          dueAmount: dueAmt.toFixed(2),
          dueStatus: isOwing
            ? amtRecv > 0
              ? 'partially_paid'
              : 'unpaid'
            : 'cleared',
          notes: isOwing
            ? 'Sample customer due balance'
            : 'Standard counter sale',
          status: 'completed',
          createdAt: sDate,
        });

        await SaleItem.create({
          saleId: createdSale.id,
          medicineId: med.id,
          batchNumber: 'BX-SAMPLE',
          expiryDate: new Date('2027-12-31'),
          unitPrice: (item.total / item.count).toFixed(2),
          quantity: item.count,
          subtotal: item.total.toFixed(2),
          createdAt: sDate,
        });
      }
      console.log(`✅ Seeded ${sampleOffsets.length} historical sample sales!`);
    }
  } else {
    console.log('ℹ️  Sales records already exist. Skipping sample sales seed.');
  }

  process.exit(0);
}

seed().catch((error) => {
  console.error('❌ Seed failed:', error);
  process.exit(1);
});
