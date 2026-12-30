import { redis } from '@/lib/auth/redis';

/**
 * Redis-backed fixed-window rate limiter.
 * Returns true when the request is allowed, false when the limit is exceeded.
 *
 * key: unique identifier, e.g. `login:<ip>:<email>`
 */
export async function checkRateLimit(
  key: string,
  maxAttempts = 5,
  windowSeconds = 15 * 60,
): Promise<boolean> {
  const redisKey = `rate:${key}`;
  const count = await redis.incr(redisKey);
  if (count === 1) {
    await redis.expire(redisKey, windowSeconds);
  }
  return count <= maxAttempts;
}

/** Extract best-effort client IP from proxy headers. */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]!.trim();
  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  return 'unknown';
}
