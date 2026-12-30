import { createHash, randomBytes } from 'node:crypto';
import { db } from '@/lib/db';
import { users } from '@/drizzle/schema';
import { eq } from 'drizzle-orm';
import { redis } from '@/lib/auth/redis';
import type { SessionUser } from '@/lib/auth/authorize';
import { NextResponse } from 'next/dist/server/web/spec-extension/response';

export const SESSION_COOKIE_NAME = 'session_id';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

const REDIS_SESSION_PREFIX = 'sess:';
const REDIS_USER_SESSIONS_PREFIX = 'sess:user:';

/** Generate a 32-byte (256-bit) opaque session token. */
function randomToken(): string {
  return randomBytes(32).toString('hex');
}

/** SHA-256 hex digest of the token (never store raw token server-side). */
function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Create a new session for the given user.
 * Stores hash -> userId in Redis with TTL; tracks token hashes per user for revocation.
 * Returns the raw token to be set in the HttpOnly cookie.
 */
export async function createSession(userId: string): Promise<string> {
  const token = randomToken();
  const hash = tokenHash(token);

  // Store session mapping with TTL
  await redis.set(`${REDIS_SESSION_PREFIX}${hash}`, userId, 'EX', SESSION_TTL_SECONDS);
  // Track this hash for the user to allow bulk revocation
  await redis.sadd(`${REDIS_USER_SESSIONS_PREFIX}${userId}`, hash);

  return token;
}

/** Set the session cookie on a NextResponse. HttpOnly, Secure (prod only), SameSite=Lax, Path=/, explicit expires. */
export function setSessionCookie(response: NextResponse, token: string): void {
  const isProd = process.env.NODE_ENV === 'production';
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
    expires: expiresAt,
  });
}

/**
 * Read the current session user from Redis via the session cookie.
 * Returns null when there is no cookie, no matching Redis key, or the user is inactive/deleted.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const { cookies } = await import('next/headers');
  const cookieStore = await cookies();
  const cookie = cookieStore.get(SESSION_COOKIE_NAME);
  if (!cookie?.value) return null;

  const hash = tokenHash(cookie.value);
  const userId = await redis.get(`${REDIS_SESSION_PREFIX}${hash}`);
  if (!userId) return null;

  // Fetch user role + active flag from DB (source of truth for permissions)
  const rows = await db
    .select({ id: users.id, role: users.role, active: users.active })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  const user = rows[0] ?? null;
  if (!user || !user.active) return null;
  return user;
}

/**
 * Delete the current session (revocation) and clear the cookie.
 * Called by logout.
 */
export async function destroySession(): Promise<void> {
  const { cookies } = await import('next/headers');
  const cookieStore = await cookies();
  const cookie = cookieStore.get(SESSION_COOKIE_NAME);
  if (!cookie?.value) {
    cookieStore.delete(SESSION_COOKIE_NAME);
    return;
  }

  const hash = tokenHash(cookie.value);
  const userId = await redis.get(`${REDIS_SESSION_PREFIX}${hash}`);
  if (userId) {
    await redis.srem(`${REDIS_USER_SESSIONS_PREFIX}${userId}`, hash);
  }
  await redis.del(`${REDIS_SESSION_PREFIX}${hash}`);
  cookieStore.delete(SESSION_COOKIE_NAME);
}

/**
 * Revoke ALL sessions of a user — used on privilege-relevant events
 * (password change, role change, account disable).
 */
export async function revokeAllSessions(userId: string): Promise<void> {
  const hashes = await redis.smembers(`${REDIS_USER_SESSIONS_PREFIX}${userId}`);
  if (hashes.length === 0) return;
  const pipeline = redis.pipeline();
  for (const h of hashes) {
    pipeline.del(`${REDIS_SESSION_PREFIX}${h}`);
  }
  pipeline.del(`${REDIS_USER_SESSIONS_PREFIX}${userId}`);
  await pipeline.exec();
}

/**
 * Housekeeping: not needed with Redis TTL, kept for interface compatibility.
 * No-op in Redis-backed implementation.
 */
export async function purgeExpiredSessions(): Promise<void> {
  // Redis expires keys automatically
}
