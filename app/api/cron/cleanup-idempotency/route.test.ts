import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/db', () => ({
  db: { delete: vi.fn() },
}));

import { GET } from '@/app/api/cron/cleanup-idempotency/route';
import { db } from '@/lib/db';

const SECRET = 'test-cron-secret';

function request(auth?: string) {
  const headers: Record<string, string> = {};
  if (auth) headers.Authorization = auth;
  return new Request('http://localhost/api/cron/cleanup-idempotency', { headers });
}

describe('GET /api/cron/cleanup-idempotency', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = SECRET;
  });

  it('returns 401 without Authorization header', async () => {
    const res = await GET(request());
    expect(res.status).toBe(401);
  });

  it('returns 401 with a wrong secret', async () => {
    const res = await GET(request('Bearer wrong'));
    expect(res.status).toBe(401);
  });

  it('deletes expired keys and returns the count', async () => {
    const returning = vi.fn().mockResolvedValue([{ key: 'a' }, { key: 'b' }]);
    const where = vi.fn(() => ({ returning }));
    vi.mocked(db.delete).mockReturnValue({ where } as never);

    const res = await GET(request(`Bearer ${SECRET}`));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: 2 });
    expect(db.delete).toHaveBeenCalledOnce();
    expect(where).toHaveBeenCalledOnce();
  });
});
