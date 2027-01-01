import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/auth/redis', () => {
  const store = new Map<string, number>();
  return {
    redis: {
      incr: vi.fn(async (key: string) => {
        const n = (store.get(key) ?? 0) + 1;
        store.set(key, n);
        return n;
      }),
      expire: vi.fn(),
    },
  };
});

import { checkRateLimit } from '@/lib/auth/rateLimit';

describe('checkRateLimit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows requests within the limit', async () => {
    const ok = await checkRateLimit('test:key1', 3, 60);
    expect(ok).toBe(true);
  });

  it('blocks requests exceeding the limit', async () => {
    await checkRateLimit('test:key2', 2, 60);
    await checkRateLimit('test:key2', 2, 60);
    const ok = await checkRateLimit('test:key2', 2, 60);
    expect(ok).toBe(false);
  });

  it('tracks different keys independently', async () => {
    await checkRateLimit('test:a', 1, 60);
    await checkRateLimit('test:b', 1, 60);
    const okA = await checkRateLimit('test:a', 1, 60);
    const okB = await checkRateLimit('test:b', 1, 60);
    expect(okA).toBe(false);
    expect(okB).toBe(false);
  });
});
