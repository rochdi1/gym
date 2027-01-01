import { Suspense } from 'react';
import { AppHeader } from '@/components/AppHeader';
import { BookingsList } from '@/components/BookingsList';
import { requirePageUser } from '@/lib/auth/pageAuth';
import { db } from '@/lib/db';
import { bookings, gymClasses } from '@/drizzle/schema';
import { and, desc, eq, ne } from 'drizzle-orm';

export default function BookingsPage() {
  return (
    <div className="flex flex-col flex-1">
      <Suspense fallback={null}>
        <AppHeader />
      </Suspense>
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 pb-16">
        <Suspense fallback={<p className="text-muted">Loading…</p>}>
          <BookingsContent />
        </Suspense>
      </main>
    </div>
  );
}

async function BookingsContent() {
  const user = await requirePageUser();

  const rows = await db
    .select({
      id: bookings.id,
      status: bookings.status,
      createdAt: bookings.createdAt,
      classId: gymClasses.id,
      className: gymClasses.name,
      startsAt: gymClasses.startsAt,
      endsAt: gymClasses.endsAt,
    })
    .from(bookings)
    .innerJoin(gymClasses, eq(bookings.classId, gymClasses.id))
    .where(and(eq(bookings.userId, user.id), ne(bookings.status, 'cancelled')))
    .orderBy(desc(bookings.createdAt));

  return (
    <BookingsList
      bookings={rows.map((r) => ({
        id: r.id,
        classId: r.classId,
        className: r.className,
        startsAt: r.startsAt.toISOString(),
        endsAt: r.endsAt.toISOString(),
      }))}
    />
  );
}
