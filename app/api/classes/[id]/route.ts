import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireSession } from '@/lib/auth/guard';
import { getClassForUser } from '@/lib/classes';

const paramsSchema = z.object({ id: z.string().uuid() });

/**
 * GET /api/classes/[id]
 * Returns a single class with remaining spots and whether the caller
 * already holds a confirmed booking.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireSession();
  if (errorResponse) return errorResponse;

  const parsed = paramsSchema.safeParse(await params);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid class id' }, { status: 400 });
  }

  try {
    const row = await getClassForUser(parsed.data.id, user.id);
    if (!row) {
      return NextResponse.json({ error: 'Class not found' }, { status: 404 });
    }
    return NextResponse.json(row);
  } catch (error) {
    console.error('Get class error:', error);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}
