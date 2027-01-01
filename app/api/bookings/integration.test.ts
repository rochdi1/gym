import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { db } from '@/lib/db';
import * as schema from '@/drizzle/schema';
import { eq, and, sql } from 'drizzle-orm';
import { POST } from '@/app/api/bookings/route';
import { requireSession } from '@/lib/auth/guard';
import { csrfFailure } from '@/lib/auth/csrf';
import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';

vi.mock('@/lib/auth/guard', () => ({
  requireSession: vi.fn(),
}));
vi.mock('@/lib/auth/csrf', () => ({
  csrfFailure: vi.fn(() => false),
}));

function bookedRequest(classId: string, idempotencyKey?: string): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  return new Request('http://localhost/api/bookings', {
    method: 'POST',
    headers,
    body: JSON.stringify({ classId }),
  });
}

const testPrefix = `court-${Date.now()}`;
let userIds: string[] = [];

async function createUser(id: string) {
  const [u] = await db
    .insert(schema.users)
    .values({
      id: randomUUID(),
      email: `${id}@example.com`,
      passwordHash: 'hashed',
      role: 'member',
      active: true,
    })
    .returning();
  userIds.push(u.id);
  return u;
}

async function createClass(instructorId: string, capacity: number, startsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)) {
  const [c] = await db
    .insert(schema.gymClasses)
    .values({
      name: `${testPrefix}-class`,
      instructor: instructorId,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 4 * 60 * 60 * 1000),
      capacity,
      status: 'scheduled',
    })
    .returning();
  return c;
}

async function activeMembership(userId: string) {
  const [m] = await db
    .insert(schema.memberships)
    .values({
      userId,
      planType: 'basic',
      status: 'active',
      startDate: new Date(),
      endDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    })
    .returning();
  return m;
}

async function cleanup() {
  if (userIds.length === 0) return;
  for (const id of userIds) {
    await db.delete(schema.bookings).where(eq(schema.bookings.userId, id)).execute();
    await db.delete(schema.idempotencyKeys).where(eq(schema.idempotencyKeys.userId, id)).execute();
    await db.delete(schema.memberships).where(eq(schema.memberships.userId, id)).execute();
    await db.delete(schema.gymClasses).where(eq(schema.gymClasses.instructor, id)).execute();
    await db.delete(schema.users).where(eq(schema.users.id, id)).execute();
  }
  userIds = [];
}

const SETUP_SQL = `
DROP TABLE IF EXISTS idempotency_keys CASCADE;
DROP TABLE IF EXISTS bookings CASCADE;
DROP TABLE IF EXISTS gym_classes CASCADE;
DROP TABLE IF EXISTS memberships CASCADE;
DROP TABLE IF EXISTS users CASCADE;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email varchar(255) NOT NULL,
  password_hash varchar(255) NOT NULL,
  role varchar(255) NOT NULL DEFAULT 'member',
  active boolean NOT NULL DEFAULT false,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE gym_classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(100) NOT NULL,
  instructor uuid NOT NULL REFERENCES users(id) ON DELETE restrict,
  starts_at timestamp NOT NULL,
  ends_at timestamp NOT NULL,
  capacity integer NOT NULL,
  status varchar(255) NOT NULL DEFAULT 'scheduled',
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE cascade,
  plan_type varchar(50) NOT NULL,
  status varchar(255) NOT NULL DEFAULT 'active',
  start_date timestamp NOT NULL,
  end_date timestamp NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE cascade,
  class_id uuid NOT NULL REFERENCES gym_classes(id) ON DELETE cascade,
  status varchar(255) NOT NULL DEFAULT 'confirmed',
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE idempotency_keys (
  key text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE cascade,
  payload_hash text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending','completed','failed')),
  response_status integer,
  response_body text,
  created_at timestamp NOT NULL DEFAULT now(),
  completed_at timestamp
);

CREATE UNIQUE INDEX bookings_user_class_active_idx ON bookings (user_id, class_id) WHERE status <> 'cancelled';
CREATE INDEX bookings_user_id_idx ON bookings (user_id);
CREATE INDEX bookings_class_id_idx ON bookings (class_id);
CREATE INDEX memberships_user_id_idx ON memberships (user_id);
CREATE INDEX users_email_idx ON users (email);
CREATE INDEX gym_classes_starts_at_idx ON gym_classes (starts_at);
CREATE INDEX gym_classes_class_status_idx ON gym_classes (status);
CREATE INDEX idempotency_keys_user_id_idx ON idempotency_keys (user_id);
`;

describe('Booking concurrency & idempotency (integration)', () => {
  beforeAll(async () => {
    vi.clearAllMocks();
    await db.execute(sql.raw(SETUP_SQL));
  });

  afterAll(async () => {
    await cleanup();
    vi.restoreAllMocks();
  });

  it('creates a booking on happy path', async () => {
    const inst = await createUser(randomUUID());
    const gymClass = await createClass(inst.id, 5);
    const member = await createUser(randomUUID());
    await activeMembership(member.id);

    vi.mocked(requireSession).mockResolvedValue({
      user: { id: member.id, role: 'member' },
      errorResponse: null,
    } as never);

    const res = await POST(bookedRequest(gymClass.id));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.booking.classId).toBe(gymClass.id);
    expect(body.booking.status).toBe('confirmed');
  });

  it('CONCURRENCY: 10 simultaneous members race for 1 seat → exactly 1 success, 9 get 409, zero 500s', async () => {
    const inst = await createUser(randomUUID());
    const gymClass = await createClass(inst.id, 1);
    const members = await Promise.all(
      Array.from({ length: 10 }, (_, i) => createUser(randomUUID()))
    );
    await Promise.all(members.map((m) => activeMembership(m.id)));

    // Round-robin requireSession mock across concurrent calls
    let idx = 0;
    vi.mocked(requireSession).mockImplementation(async () => {
      const m = members[idx % members.length];
      idx++;
      return { user: { id: m.id, role: 'member' }, errorResponse: null } as never;
    });

    const responses = await Promise.all(
      members.map(() => POST(bookedRequest(gymClass.id)))
    );

    const statuses = responses.map((r) => r.status);
    const okCount = statuses.filter((s) => s === 201).length;
    const fullCount = statuses.filter((s) => s === 409).length;
    const fiveCount = statuses.filter((s) => s === 500).length;

    console.log('CONCURRENCY:', { total: members.length, okCount, fullCount, fiveCount });

    expect(okCount).toBe(1);
    expect(fullCount).toBe(9);
    expect(fiveCount).toBe(0);

    const count = await db
      .select({ count: sql`count(*)::int` })
      .from(schema.bookings)
      .where(eq(schema.bookings.classId, gymClass.id));
    expect(Number(count[0].count)).toBe(1);
  });

  it('IDEMPOTENCY: 5 simultaneous requests same Idempotency-Key same member → 1 booking, all same payload', async () => {
    const inst = await createUser(randomUUID());
    const gymClass = await createClass(inst.id, 5);
    const member = await createUser(randomUUID());
    await activeMembership(member.id);

    vi.mocked(requireSession).mockResolvedValue({
      user: { id: member.id, role: 'member' },
      errorResponse: null,
    } as never);

    const idKey = `idem-${testPrefix}`;
    const results = await Promise.all(
      Array.from({ length: 5 }, async () => {
        const res = await POST(bookedRequest(gymClass.id, idKey));
        const body = await res.json();
        return { status: res.status, body };
      })
    );

    console.log('IDEMPOTENCY:', results.map((r) => r.status));

    // Exactly 1 booking in DB
    const count = await db
      .select({ count: sql`count(*)::int` })
      .from(schema.bookings)
      .where(
        and(
          eq(schema.bookings.classId, gymClass.id),
          eq(schema.bookings.status, 'confirmed')
        )
      );
    expect(Number(count[0].count)).toBe(1);

    // All responses that have a booking body must reference the same booking id
    const bookingIds = results
      .filter((r) => r.body?.booking?.id)
      .map((r) => r.body.booking.id);
    expect(bookingIds.length).toBeGreaterThan(0);
    expect(new Set(bookingIds).size).toBe(1);
  });
});