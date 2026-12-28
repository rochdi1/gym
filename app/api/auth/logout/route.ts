import { NextResponse } from 'next/server';
import { destroySession } from '@/lib/auth/session';

/**
 * POST /api/auth/logout
 *
 * Revokes the DB-backed session row and clears the cookie.
 */
export async function POST() {
  await destroySession();
  return NextResponse.json({ success: true });
}