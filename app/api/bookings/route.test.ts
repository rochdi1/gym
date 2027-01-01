import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextResponse } from 'next/server';

vi.mock('@/lib/db', () => ({
  db: { select: vi.fn(), transaction: vi.fn() },
}));
vi.mock('@/lib/auth/guard', () => ({ requireSession: vi.fn() }));
vi.mock('@/lib/auth/csrf', () => ({
  csrfFailure: vi.fn(() => false),
  isSameOrigin: vi.fn(() => true),
}));
vi.mock('@/lib/auth/rateLimit', () => ({
  checkRateLimit: vi.fn(async () => true),
}));

import { GET, POST, DELETE } from '@/app/api/bookings/route';
import { requireSession } from '@/lib/auth/guard';
import { csrfFailure, isSameOrigin } from '@/lib/auth/csrf';
import { checkRateLimit } from '@/lib/auth/rateLimit';
import { db } from '@/lib/db';

const memberUser = { id: 'user-1', role: 'member' as const };
const adminUser = { id: 'admin-1', role: 'admin' as const };

const futureDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
const soonDate = new Date(Date.now() + 60 * 60 * 1000);
const pastDate = new Date(Date.now() - 60 * 60 * 1000);

const validClassId = '00000000-0000-0000-0000-000000000000';
const validBookingId = '11111111-1111-1111-1111-111111111111';

/** Minimal thenable chain standing in for a Drizzle query builder. */
function chain(result: unknown) {
  const obj = {
    from: () => obj,
    innerJoin: () => obj,
    where: () => obj,
    orderBy: () => obj,
    limit: () => obj,
    for: () => obj,
    values: () => obj,
    set: () => obj,
    returning: () => obj,
    then: (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve),
  };
  return obj;
}

interface TxResults {
  /** Each entry is the result array for one successive `tx.select()` call. */
  selects?: unknown[];
  insert?: unknown;
  update?: unknown;
}

function makeTx(results: TxResults) {
  const selects = [...(results.selects ?? [])];
  return {
    select: vi.fn(() => chain(selects.shift() ?? [])),
    insert: vi.fn(() => chain(results.insert ?? [])),
    update: vi.fn(() => chain(results.update ?? [])),
  };
}

function useTransaction(tx: ReturnType<typeof makeTx>) {
  vi.mocked(db.transaction).mockImplementation((async (cb: (t: typeof tx) => unknown) =>
    cb(tx)) as never);
}

function authenticatedAs(user: typeof memberUser | typeof adminUser) {
  vi.mocked(requireSession).mockResolvedValue({ user, errorResponse: null } as never);
}

function unauthenticated() {
  vi.mocked(requireSession).mockResolvedValue({
    user: null,
    errorResponse: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
  } as never);
}

const postRequest = (body: unknown = { classId: validClassId }) =>
  new Request('http://localhost/api/bookings', {
    method: 'POST',
    body: JSON.stringify(body),
  });

const deleteRequest = (bookingId = validBookingId) =>
  new Request(`http://localhost/api/bookings?bookingId=${bookingId}`, {
    method: 'DELETE',
  });

beforeEach(() => {
  vi.clearAllMocks();
  authenticatedAs(memberUser);
  vi.mocked(csrfFailure).mockReturnValue(false);
  vi.mocked(isSameOrigin).mockReturnValue(true);
});

describe('GET /api/bookings', () => {
  it('returns 401 when session is missing', async () => {
    unauthenticated();
    const res = await GET(new Request('http://localhost/api/bookings'));
    expect(res.status).toBe(401);
  });

  it('returns the member bookings', async () => {
    vi.mocked(db.select).mockReturnValue(chain([{ id: 'b1' }]) as never);
    const res = await GET(new Request('http://localhost/api/bookings'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: 'b1' }]);
  });

  it('returns all bookings for an admin', async () => {
    authenticatedAs(adminUser);
    vi.mocked(db.select).mockReturnValue(
      chain([{ id: 'b1', userId: 'someone-else' }]) as never
    );
    const res = await GET(new Request('http://localhost/api/bookings'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: 'b1', userId: 'someone-else' }]);
  });
});

describe('POST /api/bookings', () => {
  it('returns 401 when session is missing', async () => {
    unauthenticated();
    const res = await POST(postRequest());
    expect(res.status).toBe(401);
  });

  it('returns 403 when CSRF check fails', async () => {
    vi.mocked(csrfFailure).mockReturnValueOnce(true);
    const res = await POST(postRequest());
    expect(res.status).toBe(403);
  });

  it('returns 429 when rate limit exceeded', async () => {
    vi.mocked(checkRateLimit).mockResolvedValueOnce(false);
    const res = await POST(postRequest());
    expect(res.status).toBe(429);
    expect(vi.mocked(checkRateLimit).mock.calls[0][0]).toBe('bookings:user-1');
  });

  it('returns 400 when body is invalid', async () => {
    const res = await POST(postRequest({}));
    expect(res.status).toBe(400);
  });

  it('returns 404 when the class does not exist', async () => {
    useTransaction(makeTx({ selects: [[]] }));
    const res = await POST(postRequest());
    expect(res.status).toBe(404);
  });

  it('returns 400 when the class has already started', async () => {
    useTransaction(
      makeTx({ selects: [[{ id: 'class-1', startsAt: pastDate, capacity: 10, status: 'scheduled' }]] })
    );
    const res = await POST(postRequest());
    expect(res.status).toBe(400);
  });

  it('returns 400 when the class is completed', async () => {
    useTransaction(
      makeTx({
        selects: [[{ id: 'class-1', startsAt: futureDate, capacity: 10, status: 'completed' }]],
      })
    );
    const res = await POST(postRequest());
    expect(res.status).toBe(400);
  });

  it('returns 403 when the user has no active membership', async () => {
    useTransaction(
      makeTx({
        selects: [
          [{ id: 'class-1', startsAt: futureDate, capacity: 10, status: 'scheduled' }],
          [],
        ],
      })
    );
    const res = await POST(postRequest());
    expect(res.status).toBe(403);
  });

  it('returns 409 when the user already has a non-cancelled booking', async () => {
    useTransaction(
      makeTx({
        selects: [
          [{ id: 'class-1', startsAt: futureDate, capacity: 10, status: 'scheduled' }],
          [{ id: 'membership-1' }],
          [{ id: 'booking-1' }],
        ],
      })
    );
    const res = await POST(postRequest());
    expect(res.status).toBe(409);
  });

  it('returns 409 when the class is full', async () => {
    useTransaction(
      makeTx({
        selects: [
          [{ id: 'class-1', startsAt: futureDate, capacity: 1, status: 'scheduled' }],
          [{ id: 'membership-1' }],
          [],
          [{ count: 1 }],
        ],
      })
    );
    const res = await POST(postRequest());
    expect(res.status).toBe(409);
  });

  it('returns 201 when booking succeeds', async () => {
    useTransaction(
      makeTx({
        selects: [
          [{ id: 'class-1', startsAt: futureDate, capacity: 10, status: 'scheduled' }],
          [{ id: 'membership-1' }],
          [],
          [{ count: 0 }],
        ],
        insert: [{ id: 'booking-1', status: 'confirmed' }],
      })
    );
    const res = await POST(postRequest());
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      booking: { id: 'booking-1', status: 'confirmed' },
    });
  });

  it('returns 500 when the transaction throws', async () => {
    vi.mocked(db.transaction).mockRejectedValue(new Error('db down') as never);
    const res = await POST(postRequest());
    expect(res.status).toBe(500);
  });
});

describe('DELETE /api/bookings', () => {
  it('returns 401 when session is missing', async () => {
    unauthenticated();
    const res = await DELETE(deleteRequest());
    expect(res.status).toBe(401);
  });

  it('returns 403 when CSRF check fails', async () => {
    vi.mocked(isSameOrigin).mockReturnValueOnce(false);
    const res = await DELETE(deleteRequest());
    expect(res.status).toBe(403);
  });

  it('returns 400 when bookingId is invalid', async () => {
    const res = await DELETE(deleteRequest('not-a-uuid'));
    expect(res.status).toBe(400);
  });

  it('returns 404 when the booking does not exist or belongs to someone else', async () => {
    useTransaction(makeTx({ selects: [[]] }));
    const res = await DELETE(deleteRequest());
    expect(res.status).toBe(404);
  });

  it('is idempotent for an already-cancelled booking', async () => {
    useTransaction(
      makeTx({
        selects: [[{ id: 'booking-1', classId: 'class-1', status: 'cancelled' }]],
      })
    );
    const res = await DELETE(deleteRequest());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      booking: { id: 'booking-1', classId: 'class-1', status: 'cancelled' },
    });
  });

  it('returns 404 when the class is not found', async () => {
    useTransaction(
      makeTx({
        selects: [
          [{ id: 'booking-1', classId: 'class-1', status: 'confirmed' }],
          [],
        ],
      })
    );
    const res = await DELETE(deleteRequest());
    expect(res.status).toBe(404);
  });

  it('returns 400 when the cancellation cutoff has passed', async () => {
    useTransaction(
      makeTx({
        selects: [
          [{ id: 'booking-1', classId: 'class-1', status: 'confirmed' }],
          [{ id: 'class-1', startsAt: soonDate }],
        ],
      })
    );
    const res = await DELETE(deleteRequest());
    expect(res.status).toBe(400);
  });

  it('returns 200 when cancellation succeeds', async () => {
    useTransaction(
      makeTx({
        selects: [
          [{ id: 'booking-1', classId: 'class-1', status: 'confirmed' }],
          [{ id: 'class-1', startsAt: futureDate }],
        ],
        update: [{ id: 'booking-1', status: 'cancelled' }],
      })
    );
    const res = await DELETE(deleteRequest());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      booking: { id: 'booking-1', status: 'cancelled' },
    });
  });

  it('returns 500 when the transaction throws', async () => {
    vi.mocked(db.transaction).mockRejectedValue(new Error('db down') as never);
    const res = await DELETE(deleteRequest());
    expect(res.status).toBe(500);
  });
});
