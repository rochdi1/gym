import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextResponse } from 'next/server';

vi.mock('@/lib/auth/guard', () => ({ requireSession: vi.fn() }));

import { GET } from '@/app/api/auth/me/route';
import { requireSession } from '@/lib/auth/guard';

function authenticatedAs(user: { id: string; role: 'member' | 'trainer' | 'admin' }) {
  vi.mocked(requireSession).mockResolvedValue({ user, errorResponse: null } as never);
}

function unauthenticated() {
  vi.mocked(requireSession).mockResolvedValue({
    user: null,
    errorResponse: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
  } as never);
}

describe('GET /api/auth/me', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authenticatedAs({ id: 'user-1', role: 'member' });
  });

  it('returns 401 when there is no session', async () => {
    unauthenticated();
    const res = await GET();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Unauthorized' });
  });

  it('returns the session user id and role', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'user-1', role: 'member' });
  });

  it('returns the admin role for an admin session', async () => {
    authenticatedAs({ id: 'admin-1', role: 'admin' });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'admin-1', role: 'admin' });
  });

  it('does not leak sensitive user fields', async () => {
    authenticatedAs({ id: 'user-1', role: 'member' });
    const res = await GET();
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(['id', 'role']);
  });
});
