import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextResponse } from 'next/server';

vi.mock('@/lib/auth/guard', () => ({ requireSession: vi.fn() }));
vi.mock('@/lib/classes', () => ({ getClassForUser: vi.fn() }));

import { GET } from '@/app/api/classes/[id]/route';
import { requireSession } from '@/lib/auth/guard';
import { getClassForUser } from '@/lib/classes';

const CLASS_ID = '00000000-0000-0000-0000-000000000000';

function authenticatedAs(user: { id: string; role: 'member' | 'trainer' | 'admin' }) {
  vi.mocked(requireSession).mockResolvedValue({ user, errorResponse: null } as never);
}

function unauthenticated() {
  vi.mocked(requireSession).mockResolvedValue({
    user: null,
    errorResponse: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
  } as never);
}

function req(id: string = CLASS_ID) {
  return GET(new Request('http://localhost/api/classes/x'), {
    params: Promise.resolve({ id }),
  });
}

const sampleClass = {
  id: CLASS_ID,
  name: 'Morning Yoga',
  instructor: 'user-2',
  instructorEmail: 'alice@example.com',
  startsAt: new Date('2027-01-08T09:00:00Z'),
  endsAt: new Date('2027-01-08T10:00:00Z'),
  capacity: 3,
  status: 'scheduled',
  bookedCount: 1,
  spotsLeft: 2,
  bookedByMe: false,
};

describe('GET /api/classes/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authenticatedAs({ id: 'user-1', role: 'member' });
    vi.mocked(getClassForUser).mockResolvedValue(sampleClass);
  });

  it('returns 401 when there is no session', async () => {
    unauthenticated();
    const res = await req();
    expect(res.status).toBe(401);
    expect(getClassForUser).not.toHaveBeenCalled();
  });

  it('returns 400 for a non-uuid class id', async () => {
    const res = await req('not-a-uuid');
    expect(res.status).toBe(400);
    expect(getClassForUser).not.toHaveBeenCalled();
  });

  it('returns the class for the session user', async () => {
    const res = await req();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      id: CLASS_ID,
      name: 'Morning Yoga',
      spotsLeft: 2,
      bookedByMe: false,
    });
    expect(getClassForUser).toHaveBeenCalledWith(CLASS_ID, 'user-1');
  });

  it('returns 404 when the class does not exist', async () => {
    vi.mocked(getClassForUser).mockResolvedValue(null);
    const res = await req();
    expect(res.status).toBe(404);
  });

  it('returns 500 when the class query fails', async () => {
    vi.mocked(getClassForUser).mockRejectedValue(new Error('db down'));
    const res = await req();
    expect(res.status).toBe(500);
  });
});
