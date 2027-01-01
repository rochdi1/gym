import { Suspense } from 'react';
import { AppHeader } from '@/components/AppHeader';
import { ScheduleView } from '@/components/ScheduleView';
import { requirePageUser } from '@/lib/auth/pageAuth';
import { listUpcomingClasses } from '@/lib/classes';

export default function Home() {
  return (
    <div className="flex flex-col flex-1">
      <Suspense fallback={null}>
        <AppHeader />
      </Suspense>
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 pb-16">
        <Suspense fallback={<p className="text-muted">Loading classes…</p>}>
          <ScheduleContent />
        </Suspense>
      </main>
    </div>
  );
}

async function ScheduleContent() {
  const user = await requirePageUser();
  const classes = await listUpcomingClasses(user.id);
  return <ScheduleView classes={classes} />;
}
