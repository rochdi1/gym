'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { ClassRow } from '@/lib/classes';

interface Props {
  classes: ClassRow[];
}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

function dayLabel(d: Date): string {
  if (dayKey(d) === dayKey(new Date())) return 'Today';
  return d.toLocaleDateString('en-GB', { weekday: 'short' });
}

function timeLabel(d: Date): string {
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function spotsBadge(c: ClassRow) {
  if (c.bookedByMe) {
    return <span className="rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold text-foreground">Booked</span>;
  }
  if (c.spotsLeft === 0) {
    return <span className="rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold text-muted">Full</span>;
  }
  if (c.spotsLeft <= 2) {
    return <span className="rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold text-warn">{c.spotsLeft} spots</span>;
  }
  return <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-ink">{c.spotsLeft} spots</span>;
}

export function ScheduleView({ classes }: Props) {
  const days = useMemo(() => {
    const keys: string[] = [];
    const map = new Map<string, Date>();
    for (const c of classes) {
      const k = dayKey(new Date(c.startsAt));
      if (!map.has(k)) {
        map.set(k, new Date(c.startsAt));
        keys.push(k);
      }
    }
    return keys.map((k) => ({ key: k, date: map.get(k)! }));
  }, [classes]);

  const [activeDay, setActiveDay] = useState<string | null>(days[0]?.key ?? null);

  const visible = classes.filter((c) => dayKey(new Date(c.startsAt)) === activeDay);

  return (
    <div>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Find your next class</h1>
      <p className="mt-1 text-muted">Braunschweig Studio — live availability</p>

      {days.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-2">
          {days.map((d) => (
            <button
              key={d.key}
              onClick={() => setActiveDay(d.key)}
              className={
                d.key === activeDay
                  ? 'rounded-full bg-accent px-5 py-2 text-sm font-semibold text-accent-ink'
                  : 'rounded-full px-5 py-2 text-sm text-muted hover:text-foreground'
              }
            >
              {dayLabel(d.date)}
            </button>
          ))}
        </div>
      )}

      {classes.length === 0 ? (
        <p className="mt-8 rounded-2xl bg-surface p-6 text-muted">No upcoming classes yet.</p>
      ) : (
        <ul className="mt-6 space-y-3">
          {visible.map((c) => (
            <li key={c.id}>
              <Link
                href={`/book/${c.id}`}
                className="flex items-center justify-between gap-4 rounded-2xl bg-surface px-6 py-5 transition-colors hover:bg-surface-2"
              >
                <div className="flex items-center gap-6">
                  <div className="w-16 text-center">
                    <div className="text-lg font-semibold">{timeLabel(new Date(c.startsAt))}</div>
                  </div>
                  <div>
                    <div className="font-semibold">{c.name}</div>
                    <div className="text-sm text-muted">
                      {c.instructorEmail ? c.instructorEmail.split('@')[0] : 'Instructor'}
                    </div>
                  </div>
                </div>
                {spotsBadge(c)}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
