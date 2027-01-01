import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/guard';
import { listUpcomingClasses } from '@/lib/classes';

/**
 * GET /api/classes
 * Lists upcoming scheduled classes with remaining spots.
 */
export async function GET() {
  const { user, errorResponse } = await requireSession();
  if (errorResponse) return errorResponse;

  try {
    return NextResponse.json(await listUpcomingClasses(user.id));
  } catch (error) {
    console.error('List classes error:', error);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}
