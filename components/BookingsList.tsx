'use client';

import Link from 'next/link';
import { useState } from 'react';

export interface BookingItem {
  id: string;
  classId: string;
  className: string;
  startsAt: string;
  endsAt: string;
}

function formatDate(d: string): string {
  return new Date(d).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

function formatTime(d: string): string {
  return new Date(d).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function BookingsList({ bookings: initial }: { bookings: BookingItem[] }) {
  const [items, setItems] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function cancel(id: string) {
    setError(null);
    setBusyId(id);
    try {
      const res = await fetch(`/api/bookings?bookingId=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? 'Could not cancel this booking.');
        return;
      }
      setItems((prev) => prev.filter((b) => b.id !== id));
    } catch {
      setError('Network error — please try again.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">My Bookings</h1>

      {error && (
        <p role="alert" className="mt-4 rounded-xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn">
          {error}
        </p>
      )}

      {items.length === 0 ? (
        <div className="mt-8 rounded-2xl bg-surface p-6">
          <p className="text-muted">No upcoming bookings.</p>
          <Link href="/" className="mt-2 inline-block text-accent hover:underline">
            Find a class
          </Link>
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {items.map((b) => (
            <li
              key={b.id}
              className="flex items-center justify-between gap-4 rounded-2xl bg-surface px-6 py-5"
            >
              <div className="flex items-center gap-6">
                <div className="w-16 text-center">
                  <div className="text-lg font-semibold">{formatTime(b.startsAt)}</div>
                  <div className="text-xs text-muted">{formatDate(b.startsAt)}</div>
                </div>
                <div>
                  <div className="font-semibold">{b.className}</div>
                  <div className="text-sm text-muted">
                    {formatTime(b.startsAt)} – {formatTime(b.endsAt)}
                  </div>
                </div>
              </div>
              <button
                onClick={() => cancel(b.id)}
                disabled={busyId === b.id}
                className="rounded-full border border-border px-4 py-2 text-xs font-medium text-muted hover:border-warn hover:text-warn disabled:opacity-50"
              >
                {busyId === b.id ? 'Cancelling…' : 'Cancel'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
