import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextResponse } from 'next/server';

vi.mock('@/lib/auth/guard', () => ({ requireSession: vi.fn() }));
vi.mock('@/lib/classes', () => ({ listUpcomingClasses: vi.fn() }));

import { GET } from '@/app/api/classes/route';
import { requireSession } from '@/lib/auth/guard';
import { listUpcomingClasses } from '@/lib/classes';

function authenticatedAs(user: { id: string; role: 'member' | 'trainer' | 'admin' }) {
  vi.mocked(requireSession).mockResolvedValue({ user, errorResponse: null } as never);
}

function unauthenticated() {
  vi.mocked(requireSession).mockResolvedValue({
    user: null,
    errorResponse: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
  } as never);
}

const sampleClass = {
  id: 'class-1',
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

describe('GET /api/classes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authenticatedAs({ id: 'user-1', role: 'member' });
    vi.mocked(listUpcomingClasses).mockResolvedValue([sampleClass]);
  });

  it('returns 401 when there is no session', async () => {
    unauthenticated();
    const res = await GET();
    expect(res.status).toBe(401);
    expect(listUpcomingClasses).not.toHaveBeenCalled();
  });

  it('returns upcoming classes for the session user', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({
      id: 'class-1',
      name: 'Morning Yoga',
      capacity: 3,
      bookedCount: 1,
      spotsLeft: 2,
      bookedByMe: false,
    });
    expect(listUpcomingClasses).toHaveBeenCalledWith('user-1');
  });

  it('returns an empty list when there are no upcoming classes', async () => {
    vi.mocked(listUpcomingClasses).mockResolvedValue([]);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('scopes the class list to the authenticated user', async () => {
    authenticatedAs({ id: 'other-user', role: 'member' });
    await GET();
    expect(listUpcomingClasses).toHaveBeenCalledWith('other-user');
  });

  it('allows trainers and admins to list classes', async () => {
    authenticatedAs({ id: 'admin-1', role: 'admin' });
    const res = await GET();
    expect(res.status).toBe(200);
  });

  it('returns 500 when the class query fails', async () => {
    vi.mocked(listUpcomingClasses).mockRejectedValue(new Error('db down'));
    const res = await GET();
    expect(res.status).toBe(500);
  });
});
