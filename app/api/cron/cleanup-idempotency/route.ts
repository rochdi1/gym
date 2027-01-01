import { NextResponse } from 'next/server';
import { inArray, lt, and } from 'drizzle-orm';
import { idempotencyKeys } from '@/drizzle/schema';
import { db } from '@/lib/db';

export async function GET(request: Request) {
  // Protect with cron secret
  const auth = request.headers.get('Authorization');
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const deleted = await db.delete(idempotencyKeys)
    .where(
      and(
        inArray(idempotencyKeys.status, ['completed', 'failed']),
        lt(idempotencyKeys.completedAt, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000))
      )
    )
    .returning({ key: idempotencyKeys.key });

  return NextResponse.json({ deleted: deleted.length });
}