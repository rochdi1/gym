import { pgTable, uuid, varchar, timestamp, integer, pgEnum, index, boolean, text } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

export const roleEnum = pgEnum('role', ['member', 'trainer', 'admin']);

export const membershipStatusEnum = pgEnum('membership_status', [
  'active',
  'paused',
  'cancelled',
]);

export const classStatusEnum = pgEnum('class_status', [
  'scheduled',
  'active',
  'completed',
]);

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: varchar('email', { length: 255 }).notNull(),
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    role: roleEnum('role').notNull().default('member'),
    active: boolean('active').notNull().default(false),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    emailIdx: index('users_email_idx').on(table.email),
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
    endDate: timestamp('end_date').notNull(),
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
    instructor: uuid('instructor').notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    startsAt: timestamp('starts_at').notNull(),
    endsAt: timestamp('ends_at').notNull(),
    capacity: integer('capacity').notNull(),
    status: varchar('status', {
      enum: ['scheduled', 'active', 'completed'],
    }).notNull().default('scheduled'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    startsAtIdx: index('gym_classes_starts_at_idx').on(table.startsAt),
    classStatusIdx: index('gym_classes_class_status_idx').on(table.status),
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
      enum: ['confirmed', 'cancelled'],
    }).notNull().default('confirmed'),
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

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    key: text('key').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    payloadHash: text('payload_hash').notNull(),
    status: text('status', { enum: ['pending', 'completed', 'failed'] })
      .notNull()
      .default('pending'),
    responseStatus: integer('response_status'),
    responseBody: text('response_body'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    completedAt: timestamp('completed_at'),
  },
  (table) => ({
    userIdx: index('idempotency_keys_user_id_idx').on(table.userId),
  })
);

export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(memberships),
  bookings: many(bookings),
  taughtClasses: many(gymClasses, { relationName: 'instructor' }),
}));

export const membershipsRelations = relations(memberships, ({ one }) => ({
  user: one(users, {
    fields: [memberships.userId],
    references: [users.id],
  }),
}));

export const gymClassesRelations = relations(gymClasses, ({ one, many }) => ({
  instructorUser: one(users, {
    fields: [gymClasses.instructor],
    references: [users.id],
    relationName: 'instructor',
  }),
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