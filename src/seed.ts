import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { Role, UserStatus } from './common/types/index.js';
import { createDbClient } from './prisma/db.js';

async function seed() {
  const db = createDbClient();
  const User = db.orm.public.User;

  const adminEmail = 'admin@shodesh.com';
  const adminPassword = 'Admin@123';
  const adminName = 'Admin';

  console.log('🌱 Seeding admin user...');

  // Check if admin already exists
  const existingAdmin = await User.where({ email: adminEmail }).first();

  if (existingAdmin && !existingAdmin.isDeleted) {
    console.log(`⚠️  Admin user already exists (${adminEmail}). Skipping.`);
    process.exit(0);
  }

  const hashedPassword = await bcrypt.hash(adminPassword, 10);

  if (existingAdmin && existingAdmin.isDeleted) {
    // Restore soft-deleted admin
    await User.where({ id: existingAdmin.id }).update({
      name: adminName,
      password: hashedPassword,
      role: Role.ADMIN,
      status: UserStatus.ACTIVE,
      isDeleted: false,
    });
    console.log(`✅ Admin user restored and updated (${adminEmail})`);
  } else {
    // Create new admin
    await User.create({
      name: adminName,
      email: adminEmail,
      password: hashedPassword,
      role: Role.ADMIN,
      status: UserStatus.ACTIVE,
      isDeleted: false,
    });
    console.log(`✅ Admin user created successfully (${adminEmail})`);
  }

  console.log('   Email:    ', adminEmail);
  console.log('   Password: ', adminPassword);
  console.log('');
  console.log('⚠️  Please change the admin password after first login!');

  process.exit(0);
}

seed().catch((error) => {
  console.error('❌ Seed failed:', error);
  process.exit(1);
});
