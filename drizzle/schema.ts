import { pgTable, uuid, varchar, timestamp, integer, pgEnum, index } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

export const roleEnum = pgEnum('role', ['member', 'trainer', 'admin']);

export const membershipStatusEnum = pgEnum('membership_status', [
  'active',
  'paused',
  'cancelled',
]);

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: varchar('email', { length: 255 }).unique().notNull(),
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    role: roleEnum('role').notNull().default('member'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    emailIdx: index('users_email_idx').on(table.email),
  })
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    userIdx: index('sessions_user_id_idx').on(table.userId),
  })
);

export const memberships = pgTable(
  'memberships',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    planType: varchar('plan_type', { length: 50 }).notNull(),
    status: membershipStatusEnum('status').notNull().default('active'),
    startDate: timestamp('start_date').notNull(),
    endDate: timestamp('end_date'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    userIdx: index('memberships_user_id_idx').on(table.userId),
  })
);

export const gymClasses = pgTable(
  'gym_classes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 100 }).notNull(),
    instructor: varchar('instructor', { length: 100 }).notNull(),
    startsAt: timestamp('starts_at').notNull(),
    endsAt: timestamp('ends_at').notNull(),
    capacity: integer('capacity').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    startsAtIdx: index('gym_classes_starts_at_idx').on(table.startsAt),
  })
);

export const bookings = pgTable(
  'bookings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    classId: uuid('class_id')
      .notNull()
      .references(() => gymClasses.id, { onDelete: 'cascade' }),
    status: varchar('status', {
      enum: ['booked', 'cancelled', 'waitlisted'],
    }).notNull().default('booked'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    userIdx: index('bookings_user_id_idx').on(table.userId),
    classIdx: index('bookings_class_id_idx').on(table.classId),
    // NOTE: Re-booking after cancellation uses a partial unique index
    //   CREATE UNIQUE INDEX bookings_user_class_active_idx
    //   ON bookings (user_id, class_id) WHERE status <> 'cancelled';
    // Re-booking after cancellation inserts a NEW row (cancelled row kept as
    // history) rather than reactivating via UPDATE. This is applied manually
    // in the migration because drizzle-kit does not generate partial indexes.
  })
);

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  memberships: many(memberships),
  bookings: many(bookings),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
}));

export const membershipsRelations = relations(memberships, ({ one }) => ({
  user: one(users, {
    fields: [memberships.userId],
    references: [users.id],
  }),
}));

export const gymClassesRelations = relations(gymClasses, ({ many }) => ({
  bookings: many(bookings),
}));

export const bookingsRelations = relations(bookings, ({ one }) => ({
  user: one(users, {
    fields: [bookings.userId],
    references: [users.id],
  }),
  gymClass: one(gymClasses, {
    fields: [bookings.classId],
    references: [gymClasses.id],
  }),
}));