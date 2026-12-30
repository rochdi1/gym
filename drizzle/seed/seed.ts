// drizzle/seed/seed.ts — dev-only data seeding for Gym Management System.
// Run with: npx drizzle-kit studio or via next dev command.
import { db } from '@/lib/db';
import * as schema from '@/drizzle/schema';
import bcrypt from 'bcryptjs';

async function seed() {
  // Users
  const alicePwd = bcrypt.hashSync('password123', 10);
  const bobPwd = bcrypt.hashSync('password456', 10);

  const [alice] = await db.insert(schema.users).values({
    email: 'alice@example.com',
    passwordHash: alicePwd,
    role: 'admin',
    active: true,
  }).returning({ id: schema.users.id });

  const [bob] = await db.insert(schema.users).values({
    email: 'bob@example.com',
    passwordHash: bobPwd,
    role: 'member',
    active: true,
  }).returning({ id: schema.users.id });

  // Classes
  const [classA] = await db.insert(schema.gymClasses).values({
    name: 'Morning Yoga',
    instructor: alice.id,
    startsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    endsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000 + 4 * 60 * 60 * 1000),
    capacity: 3,
  }).returning({ id: schema.gymClasses.id });

  const [classB] = await db.insert(schema.gymClasses).values({
    name: 'Evening Spin',
    instructor: alice.id,
    startsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000 + 30 * 60 * 60 * 1000),
    endsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000 + 6 * 60 * 60 * 1000),
    capacity: 2,
  }).returning({ id: schema.gymClasses.id });

  // Memberships — end_date NOT NULL
  await db.insert(schema.memberships).values([
    {
      userId: alice.id,
      planType: 'premium',
      status: 'active' as const,
      startDate: new Date(),
      endDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    },
    {
      userId: bob.id,
      planType: 'basic',
      status: 'active' as const,
      startDate: new Date(),
      endDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    },
  ]);

  // Bookings (status already default 'confirmed')
  await db.insert(schema.bookings).values([
    { userId: bob.id, classId: classA.id, status: 'confirmed' },
    { userId: alice.id, classId: classA.id, status: 'cancelled' },
    { userId: bob.id, classId: classB.id, status: 'confirmed' },
  ]);

  console.log('Seed data applied.');
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
