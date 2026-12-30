import { NextResponse } from 'next/server';
import { z } from 'zod';
import { csrfFailure, isSameOrigin } from '@/lib/auth/csrf';
import { and, eq, gte, lte, ne, desc, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { bookings, gymClasses, memberships } from '@/drizzle/schema';
import { requireSession } from '@/lib/auth/guard';

/** Validation for POST /api/bookings */
const createBookingSchema = z.object({
  classId: z.string().uuid(),
});

/** Cancel cutoff: bookings cannot be cancelled within 2 hours before class start. */
export const CANCELLATION_CUTOFF_MS = 2 * 60 * 60 * 1000;

/**
 * GET /api/bookings
 * Lists current user's bookings with class information.
 * Admins see all bookings; members only their own non-cancelled bookings.
 */
export async function GET(_request: Request) {
  const { user, errorResponse } = await requireSession();
  if (errorResponse) return errorResponse;

  const isAdmin = user.role === 'admin';

  const userBookings = await db
    .select({
      id: bookings.id,
      userId: bookings.userId,
      status: bookings.status,
      createdAt: bookings.createdAt,
      classId: bookings.classId,
      className: gymClasses.name,
      classStatus: gymClasses.status,
      instructor: gymClasses.instructor,
    })
    .from(bookings)
    .innerJoin(gymClasses, eq(bookings.classId, gymClasses.id))
    .where(
      isAdmin
        ? undefined // admins see all bookings
        : and(eq(bookings.userId, user.id), ne(bookings.status, 'cancelled'))
    )
    .orderBy(desc(bookings.createdAt));

  return NextResponse.json(userBookings);
}

/**
 * POST /api/bookings
 * Creates a confirmed booking for the authenticated user.
 * Uses a transaction + SELECT ... FOR UPDATE on the class row to serialize capacity.
 */
export async function POST(request: Request) {
  const { user, errorResponse } = await requireSession();
  if (errorResponse) return errorResponse;

  if (csrfFailure(request)) {
    return NextResponse.json({ error: 'CSRF check failed' }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => null);
    const validation = createBookingSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const { classId } = validation.data;
    const now = new Date();

    const result = await db.transaction(async (tx) => {
      // Lock the class row so concurrent bookings are serialized.
      const [gymClass] = await tx
        .select()
        .from(gymClasses)
        .where(eq(gymClasses.id, classId))
        .for('update');

      if (!gymClass) {
        return { status: 404 as const, body: { error: 'Class not found' } };
      }

      // Reject past classes.
      if (gymClass.startsAt <= now) {
        return { status: 400 as const, body: { error: 'Class already started' } };
      }

      // Reject completed classes.
      if (gymClass.status === 'completed') {
        return { status: 400 as const, body: { error: 'Cannot book a completed class' } };
      }

      // Active membership required for the requested date.
      const [membership] = await tx
        .select()
        .from(memberships)
        .where(
          and(
            eq(memberships.userId, user.id),
            eq(memberships.status, 'active'),
            lte(memberships.startDate, gymClass.startsAt),
            gte(memberships.endDate, gymClass.startsAt)
          )
        )
        .limit(1);

      if (!membership) {
        return { status: 403 as const, body: { error: 'Active membership required' } };
      }

      // Idempotency guard: reject duplicate active booking.
      const [existing] = await tx
        .select()
        .from(bookings)
        .where(
          and(
            eq(bookings.userId, user.id),
            eq(bookings.classId, classId),
            ne(bookings.status, 'cancelled')
          )
        )
        .limit(1);

      if (existing) {
        return { status: 409 as const, body: { error: 'Already booked' } };
      }

      // Capacity check under the class row lock.
      const [{ count }] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(bookings)
        .where(
          and(eq(bookings.classId, classId), eq(bookings.status, 'confirmed'))
        );

      if (count >= gymClass.capacity) {
        return { status: 409 as const, body: { error: 'Class is full' } };
      }

      const [created] = await tx
        .insert(bookings)
        .values({
          userId: user.id,
          classId,
          status: 'confirmed',
        })
        .returning();

      return { status: 201 as const, body: { booking: created } };
    });

    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    console.error('Create booking error:', error);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}

/** Validation for DELETE /api/bookings?bookingId=... */
const cancelBookingSchema = z.object({
  bookingId: z.string().uuid(),
});

/**
 * DELETE /api/bookings?bookingId=<uuid>
 * Cancels the authenticated user's own booking. Idempotent: already-cancelled
 * bookings return success. Foreign/non-existent booking IDs return 404.
 */
export async function DELETE(request: Request) {
  const { user, errorResponse } = await requireSession();
  if (errorResponse) return errorResponse;

  // CSRF protection for mutating endpoint.
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: 'CSRF check failed' }, { status: 403 });
  }

  try {
    const url = new URL(request.url);
    const validation = cancelBookingSchema.safeParse({
      bookingId: url.searchParams.get('bookingId') ?? '',
    });
    if (!validation.success) {
      return NextResponse.json({ error: 'Invalid bookingId' }, { status: 400 });
    }

    const { bookingId } = validation.data;

    const result = await db.transaction(async (tx) => {
      // Ownership is enforced in the WHERE clause (IDOR prevention).
      const [booking] = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), eq(bookings.userId, user.id)))
        .limit(1);

      if (!booking) {
        return { status: 404 as const, body: { error: 'Booking not found' } };
      }

      // Idempotent cancel.
      if (booking.status === 'cancelled') {
        return { status: 200 as const, body: { booking } };
      }

      const [gymClass] = await tx
        .select()
        .from(gymClasses)
        .where(eq(gymClasses.id, booking.classId))
        .limit(1);

      if (!gymClass) {
        return { status: 404 as const, body: { error: 'Class not found' } };
      }

      if (gymClass.startsAt.getTime() - Date.now() < CANCELLATION_CUTOFF_MS) {
        return {
          status: 400 as const,
          body: { error: 'Cancellation cutoff has passed' },
        };
      }

      const [cancelled] = await tx
        .update(bookings)
        .set({ status: 'cancelled' })
        .where(and(eq(bookings.id, bookingId), eq(bookings.userId, user.id)))
        .returning();

      return { status: 200 as const, body: { booking: cancelled } };
    });

    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    console.error('Cancel booking error:', error);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}
