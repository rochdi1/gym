import { and, eq, gt, asc, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { gymClasses, bookings, users } from '@/drizzle/schema';

export interface ClassRow {
  id: string;
  name: string;
  instructor: string;
  instructorEmail: string | null;
  startsAt: Date;
  endsAt: Date;
  capacity: number;
  status: string;
  bookedCount: number;
  spotsLeft: number;
  bookedByMe: boolean;
}

const bookedCountSql = sql<number>`(
  select count(*)::int from ${bookings}
  where ${bookings.classId} = ${gymClasses.id}
    and ${bookings.status} = 'confirmed'
)`;

/** Upcoming scheduled classes with remaining spots, for a given user. */
export async function listUpcomingClasses(userId: string): Promise<ClassRow[]> {
  const now = new Date();
  const rows = await db
    .select({
      id: gymClasses.id,
      name: gymClasses.name,
      instructor: gymClasses.instructor,
      instructorEmail: users.email,
      startsAt: gymClasses.startsAt,
      endsAt: gymClasses.endsAt,
      capacity: gymClasses.capacity,
      status: gymClasses.status,
      bookedCount: bookedCountSql,
    })
    .from(gymClasses)
    .leftJoin(users, eq(gymClasses.instructor, users.id))
    .where(and(eq(gymClasses.status, 'scheduled'), gt(gymClasses.startsAt, now)))
    .orderBy(asc(gymClasses.startsAt));

  const mineRows = await db
    .select({ classId: bookings.classId })
    .from(bookings)
    .where(and(eq(bookings.userId, userId), eq(bookings.status, 'confirmed')));
  const mine = new Set(mineRows.map((b) => b.classId));

  return rows.map((r) => ({
    ...r,
    spotsLeft: Math.max(0, r.capacity - r.bookedCount),
    bookedByMe: mine.has(r.id),
  }));
}

/** A single class with spots and whether the user has a confirmed booking. */
export async function getClassForUser(
  classId: string,
  userId: string
): Promise<ClassRow | null> {
  const [row] = await db
    .select({
      id: gymClasses.id,
      name: gymClasses.name,
      instructor: gymClasses.instructor,
      instructorEmail: users.email,
      startsAt: gymClasses.startsAt,
      endsAt: gymClasses.endsAt,
      capacity: gymClasses.capacity,
      status: gymClasses.status,
      bookedCount: bookedCountSql,
    })
    .from(gymClasses)
    .leftJoin(users, eq(gymClasses.instructor, users.id))
    .where(eq(gymClasses.id, classId))
    .limit(1);

  if (!row) return null;

  const [mine] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(
      and(
        eq(bookings.userId, userId),
        eq(bookings.classId, classId),
        eq(bookings.status, 'confirmed')
      )
    )
    .limit(1);

  return {
    ...row,
    spotsLeft: Math.max(0, row.capacity - row.bookedCount),
    bookedByMe: !!mine,
  };
}

/** Formatting helpers shared by server components and client components. */

export function formatTime(d: Date): string {
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

export function formatDayLabel(d: Date): string {
  return d.toLocaleDateString('en-GB', { weekday: 'short' });
}

export function formatDateLabel(d: Date): string {
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

export function durationMinutes(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / 60000);
}
