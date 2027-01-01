# Idempotency Key Cleanup — Design Doc

## Intent
Idempotency keys in `idempotency_keys` accumulate forever because they never transition from `pending` to `completed`. Add the completion transition and a scheduled cleanup endpoint to delete old records.

## Goals
- Idempotency records transition to `completed` after successful booking creation
- Cleanup endpoint deletes `completed`/`failed` keys older than 30 days
- Endpoint protected by `CRON_SECRET` header for external cron (Vercel Cron, GitHub Actions, etc.)

## Non-Goals
- No in-request lazy cleanup (only scheduled)
- No pg_cron function (keep infra in app layer)
- No cleanup of pending keys for in-flight requests

## Constraints
- Must not block the booking transaction
- Must use existing Redis/Postgres (no new infra)
- Must pass `pnpm verify` (lint, typecheck, test)

## Approaches Considered
| Approach | Pros | Cons | Decision |
|----------|------|------|----------|
| **A: Next.js route handler** (`GET /api/cron/cleanup-idempotency`) | Reuses existing stack, simple, protected by header, Vercel Cron native | Requires external scheduler | **Chosen** |
| B: Standalone script + sidecar container | Explicit control, no external dependency | Another container to maintain | Rejected |
| C: Lazy in-request cleanup | No scheduler needed | Only cleans on traffic, misses inactive users | Rejected |

## Design

### 1. Fix completion transition (in `app/api/bookings/route.ts`)
After the booking INSERT succeeds and idempotency row is inserted as `pending` in the same transaction:
- Add an UPDATE to set `status = 'completed'`, `completed_at = now()` for the just-inserted key
- This happens inside the same transaction, so the record is immediately cleanable after the class date passes

### 2. Add cleanup endpoint (`app/api/cron/cleanup-idempotency/route.ts`)
```typescript
export async function GET(request: Request) {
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
    ).returning({ key: idempotencyKeys.key });
  return NextResponse.json({ deleted: deleted.length });
}
```

### 3. Migration (`drizzle/migrations/0005_idempotency_cleanup.sql`)
- Backfill `completed_at` for existing completed/failed rows
- Add comment documenting the 30-day policy

### 4. Docker Compose / Scheduler
Document: call `GET /api/cron/cleanup-idempotency` daily with `Authorization: Bearer $CRON_SECRET` via Vercel Cron / GitHub Actions / any cron service.

### 5. Tests
- Unit test for completion transition (mock transaction)
- Unit test for cleanup endpoint (requires auth, deletes correct rows)
- Integration test for end-to-end expiry

## Files to Change
- `app/api/bookings/route.ts` — add completion UPDATE
- `app/api/cron/cleanup-idempotency/route.ts` — new file
- `drizzle/migrations/0005_idempotency_cleanup.sql` — new migration
- `app/api/cron/cleanup-idempotency/route.test.ts` — new test
- `.env.example` — add `CRON_SECRET` (optional)
- `docs/handoff.md` — update TODO #2 to done

## Rollback
Delete the cron route file and revert the completion UPDATE in bookings/route.ts. No schema rollback needed (backwards-compatible).
