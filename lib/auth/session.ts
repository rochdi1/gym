import { and, eq, gt, lt } from 'drizzle-orm';
import { db } from '@/lib/db';
import { sessions, users } from '@/drizzle/schema';
import type { SessionUser } from '@/lib/auth/authorize';
import { NextResponse } from 'next/dist/server/web/spec-extension/response';

export const SESSION_COOKIE_NAME = 'session_id';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/** Create a DB-backed session row for the user; returns the session id. */
export async function createSession(userId: string): Promise<string> {
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessions).values({ id: sessionId, userId, expiresAt });

  return sessionId;
}

/** Set the session cookie on a NextResponse. HttpOnly, Secure, SameSite=Lax. */
export function setSessionCookie(response: NextResponse, sessionId: string): void {
  response.cookies.set(SESSION_COOKIE_NAME, sessionId, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

/**
 * Read the current session user from the DB via the session cookie.
 * Returns null when there is no cookie, no session row, or the session expired.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const { cookies } = await import('next/headers');
  const cookieStore = await cookies();
  const cookie = cookieStore.get(SESSION_COOKIE_NAME);
  if (!cookie?.value) return null;

  const rows = await db
    .select({ id: users.id, role: users.role })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(
      and(eq(sessions.id, cookie.value), gt(sessions.expiresAt, new Date()))
    )
    .limit(1);

  return rows[0] ?? null;
}

/** Delete the session row (revocation). */
export async function destroySession(): Promise<void> {
  const { cookies } = await import('next/headers');
  const cookieStore = await cookies();
  const cookie = cookieStore.get(SESSION_COOKIE_NAME);
  if (cookie?.value) {
    await db.delete(sessions).where(eq(sessions.id, cookie.value));
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
}

/** Revoke all sessions of a user — used on privilege-relevant events (password change). */
export async function revokeAllSessions(userId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

/** Housekeeping: delete expired session rows. */
export async function purgeExpiredSessions(): Promise<void> {
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
}