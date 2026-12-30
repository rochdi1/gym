import { NextResponse } from 'next/server';
import { destroySession } from '@/lib/auth/session';
import { csrfFailure } from '@/lib/auth/csrf';

/**
 * POST /api/auth/logout
 *
 * Revokes the DB-backed session row and clears the cookie.
 * Protected by CSRF Origin/Host check.
 */
export async function POST(request: Request) {
  if (csrfFailure(request)) {
    return NextResponse.json({ error: 'CSRF check failed' }, { status: 403 });
  }
  await destroySession();
  return NextResponse.json({ success: true });
}