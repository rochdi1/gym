import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/guard';

/**
 * GET /api/auth/me
 * Returns the authenticated session user's id and role.
 * The session is a cookie (HttpOnly); there is no client-side token.
 */
export async function GET() {
  const { user, errorResponse } = await requireSession();
  if (errorResponse) return errorResponse;
  return NextResponse.json({ id: user.id, role: user.role });
}
