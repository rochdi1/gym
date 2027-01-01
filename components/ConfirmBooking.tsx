'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import type { ClassRow } from '@/lib/classes';

interface Props {
  gymClass: ClassRow;
  canBook: boolean;
}

function formatDate(d: Date): string {
  const date = new Date(d);
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

function formatTime(d: Date): string {
  return new Date(d).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function ConfirmBooking({ gymClass, canBook }: Props) {
  // One idempotency key per booking attempt. Reused across retries of the same
  // attempt so the backend can dedupe (double-click, timeout retry).
  const idempotencyKeyRef = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{ id: string } | null>(null);
  const [remaining, setRemaining] = useState(gymClass.spotsLeft);
  const [alreadyBooked, setAlreadyBooked] = useState(gymClass.bookedByMe);

  async function confirm() {
    setError(null);
    setBusy(true);

    // Generate the key once for this attempt; keep it for retries.
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }

    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKeyRef.current,
        },
        body: JSON.stringify({ classId: gymClass.id }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        setConfirmation({ id: data.booking?.id ?? '' });
        setRemaining((r) => Math.max(0, r - 1));
        setAlreadyBooked(true);
        // A new booking attempt needs a fresh key.
        idempotencyKeyRef.current = null;
        return;
      }

      switch (res.status) {
        case 401:
          setError('Your session expired. Please log in again.');
          break;
        case 409:
          if (data.error === 'Already booked') {
            setError('You already have a booking for this class.');
            setAlreadyBooked(true);
          } else if (data.error === 'Class is full') {
            setError('This class just filled up. Try another time.');
            setRemaining(0);
          } else {
            setError(data.error ?? 'Booking failed, please try again.');
          }
          break;
        case 403:
          if (data.error === 'Active membership required') {
            setError('An active membership is required to book classes.');
          } else {
            setError(data.error ?? 'You are not allowed to book this class.');
          }
          break;
        case 429:
          setError('Too many attempts — please wait a moment and try again.');
          break;
        case 400:
          setError(data.error ?? 'This class cannot be booked.');
          break;
        case 422:
          setError('Something went wrong with this request. Please try again.');
          idempotencyKeyRef.current = null; // discard mismatched key
          break;
        default:
          setError(data.error ?? 'Something went wrong. Please try again.');
      }
    } catch {
      setError('Network error — please check your connection and retry.');
    } finally {
      setBusy(false);
    }
  }

  if (confirmation) {
    return (
      <div className="flex flex-col items-center justify-center py-16">
        <div className="w-full max-w-md rounded-2xl bg-surface p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-accent">
            <svg
              viewBox="0 0 24 24"
              className="h-7 w-7 text-accent-ink"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
            >
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </div>
          <h2 className="text-2xl font-semibold">You&apos;re booked!</h2>
          <p className="mt-2 text-muted">
            {gymClass.name}
            <br />
            {formatDate(gymClass.startsAt)} · {formatTime(gymClass.startsAt)}
          </p>
          <Link
            href="/bookings"
            className="mt-6 inline-block text-accent underline-offset-4 hover:underline"
          >
            View in My Bookings
          </Link>
        </div>
      </div>
    );
  }

  const full = remaining === 0 && !alreadyBooked;
  const disabled = busy || !canBook || alreadyBooked || full;

  return (
    <div className="mx-auto max-w-md">
      <p className="text-sm text-muted">Confirm your spot</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight">{gymClass.name}</h1>

      <dl className="mt-6 divide-y divide-border rounded-2xl bg-surface px-6 py-2 text-sm">
        <div className="flex justify-between py-3">
          <dt className="text-muted">Instructor</dt>
          <dd>
            {gymClass.instructorEmail ? gymClass.instructorEmail.split('@')[0] : '—'}
          </dd>
        </div>
        <div className="flex justify-between py-3">
          <dt className="text-muted">Date</dt>
          <dd>{formatDate(gymClass.startsAt)}</dd>
        </div>
        <div className="flex justify-between py-3">
          <dt className="text-muted">Time</dt>
          <dd>
            {formatTime(gymClass.startsAt)} ·{' '}
            {Math.round(
              (new Date(gymClass.endsAt).getTime() - new Date(gymClass.startsAt).getTime()) / 60000
            )}{' '}
            min
          </dd>
        </div>
        <div className="flex justify-between py-3">
          <dt className="text-muted">Spots left</dt>
          <dd className={remaining <= 2 ? 'font-semibold text-warn' : 'font-semibold'}>
            {remaining} of {gymClass.capacity}
          </dd>
        </div>
      </dl>

      {alreadyBooked && !error && (
        <p className="mt-4 rounded-xl border border-accent/40 bg-accent/10 px-4 py-3 text-sm text-accent">
          You&apos;re already booked for this class. {' '}
          <Link href="/bookings" className="underline">
            View in My Bookings
          </Link>
        </p>
      )}

      {!canBook && (
        <p className="mt-4 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-muted">
          Only members can book classes.
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn"
        >
          {error}
          {error.includes('already have a booking') && (
            <>
              {' '}
              <Link href="/bookings" className="underline">
                View My Bookings
              </Link>
            </>
          )}
        </p>
      )}

      <button
        onClick={confirm}
        disabled={disabled}
        className="mt-6 w-full rounded-xl bg-accent px-4 py-4 font-semibold text-accent-ink transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {busy ? 'Booking…' : alreadyBooked ? 'Already booked' : full ? 'Class is full' : 'Confirm Booking'}
      </button>

      <Link href="/" className="mt-4 block text-center text-sm text-muted hover:text-foreground">
        Cancel
      </Link>
    </div>
  );
}
