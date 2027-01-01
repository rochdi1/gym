import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { AppHeader } from '@/components/AppHeader';
import { ConfirmBooking } from '@/components/ConfirmBooking';
import { requirePageUser } from '@/lib/auth/pageAuth';
import { getClassForUser } from '@/lib/classes';

export default async function BookPage({ params }: PageProps<'/book/[classId]'>) {
  const { classId } = await params;
  return (
    <div className="flex flex-col flex-1">
      <Suspense fallback={null}>
        <AppHeader />
      </Suspense>
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 pb-16">
        <Suspense fallback={<p className="text-muted">Loading…</p>}>
          <BookingContent classId={classId} />
        </Suspense>
      </main>
    </div>
  );
}

async function BookingContent({ classId }: { classId: string }) {
  const user = await requirePageUser();
  const gymClass = await getClassForUser(classId, user.id);
  if (!gymClass) notFound();

  return <ConfirmBooking gymClass={gymClass} canBook={user.role === 'member'} />;
}
