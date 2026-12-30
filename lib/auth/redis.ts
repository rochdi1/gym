import { Redis } from 'ioredis';

/**
 * Singleton Redis client for sessions and rate limiting.
 * Connection comes from REDIS_URL (redis://host:port[/db]) or
 * REDIS_HOST / REDIS_PORT defaults (localhost:6379).
 */
function createRedis(): Redis {
  if (process.env.REDIS_URL) {
    return new Redis(process.env.REDIS_URL);
  }
  return new Redis({
    host: process.env.REDIS_HOST ?? 'localhost',
    port: Number(process.env.REDIS_PORT ?? 6379),
    lazyConnect: false,
  });
}

const globalForRedis = globalThis as unknown as { redis: Redis | undefined };

export const redis: Redis = globalForRedis.redis ?? createRedis();

if (process.env.NODE_ENV !== 'production') {
  globalForRedis.redis = redis;
}
