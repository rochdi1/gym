# Handoff Log

## 2026-12-28 — branch `feat/infra-setup`

### Summary
Initial project scaffolding: governance (CLAUDE.md), two skills (feature-handoff, security-audit), CI workflow. Package.json test script points to `vitest run` but vitest is not installed in devDependencies — need to add it.

### Test Checklist
- **ADMIN:** Verify all ADMIN routes have server-side role checks in lib/auth/authorize.ts; ensure no client-trusted role claims; check that admin-only endpoints require authentication.
- **TRAINER:** Verify trainer-scoped resources are filtered by userId/role at DB query level; ensure trainer cannot access admin-only paths; test role-based RBAC flow for trainer permissions.
- **MEMBER:** Verify member self-scoped resources use `where(and(eq(table.id, id), eq(table.userId, session.userId)))` at DB query level; test cross-user IDOR attempts are rejected; confirm member cannot mutate another member's data.
- **Unauthenticated:** Flag any endpoint missing auth middleware as blocker; ensure all public routes are explicitly allow-listed; verify unauthenticated requests cannot access protected resources.

### Follow-ups / TODOs
- Add `vitest` to devDependencies and fix `pnpm verify` (currently fails on `pnpm test`).
- Create initial seed data and Drizzle migrations consistent with the CLAUDE.md schema/migration/seed conventions.
- Populate `lib/auth/authorize.ts` with ADMIN/TRAINER/MEMBER role-check helpers.
- Verify `docs/handoff.md` is created on future feature branches via `/feature-handoff` skill.

## 2026-12-29 — branch `feat/phase1-core-data-model-auth`

### Summary
- **Drizzle schema** (`drizzle/schema.ts`): users, sessions, memberships, gym_classes, bookings with FKs, relations, indexes (`users_email_idx`, `bookings_user_id_idx`, `bookings_class_id_idx`, `memberships_user_id_idx`, `gym_classes_starts_at_idx`). Partial unique index on `bookings(user_id, class_id) WHERE status <> 'cancelled'` (manual migration) prevents double-booking while allowing re-booking after cancellation.
- **HttpOnly cookie session auth** (`lib/auth/session.ts`): DB-backed sessions with 7-day TTL, `HttpOnly`/`Secure`/`SameSite=Lax` cookie, revocation on logout (`destroySession`), `revokeAllSessions` for privilege events (password change), `purgeExpiredSessions` housekeeping.
- **Server-side RBAC** (`lib/auth/authorize.ts`): three roles (`admin`, `trainer`, `member`); staff = admin + trainer. Single helper exports: `hasRole`, `isStaff`, `checkOwnership` (post-fetch IDOR check), `requiresOwnershipScope` (DB-level `eq(table.userId, session.userId)` filter). No client-trusted role claims.
- **Login/Logout endpoints** (`app/api/auth/`): Zod validation, bcrypt password hashing, same generic 401 for unknown email and wrong password (no user enumeration), generic 500 on unexpected errors, session cookie set on login.
- **Automated tests** (`lib/auth/authorize.test.ts`): 10 tests covering RBAC, IDOR ownership, and edge cases (null session, null resource) — all passing.
- **Quality gates**: `pnpm verify` (lint, typecheck, test) passes.

### Test Checklist
- **ADMIN:**
  - [ ] Admin can call admin-only endpoints via `hasRole(session, 'admin')`
  - [ ] Admin bypasses ownership checks (`isStaff` returns true for admin)
  - [ ] Admin can revoke all sessions of any user via `revokeAllSessions(userId)`
  - [ ] Admin login creates HttpOnly cookie and session row in DB
- **TRAINER:**
  - [ ] Trainer bypasses ownership checks (`isStaff` returns true for trainer)
  - [ ] Trainer cannot call admin-only endpoints (`hasRole(session, 'admin')` returns false)
  - [ ] Trainer login creates session correctly
- **MEMBER:**
  - [ ] Member self-scoped resources filtered by `eq(table.userId, session.userId)` at DB level via `requiresOwnershipScope`
  - [ ] Cross-user IDOR attempts rejected via `checkOwnership` (member A cannot access member B's data)
  - [ ] Member login creates session correctly
  - [ ] Member logout revokes own session row from DB
- **Unauthenticated:**
  - [ ] `POST /api/auth/login` accessible without auth (public) — validates Zod schema first
  - [ ] `POST /api/auth/logout` requires valid session cookie (no anonymous logout)
  - [ ] All protected routes require session (`getSessionUser` returns null without cookie)
  - [ ] Generic "Invalid credentials" error on unknown email and wrong password (no user enumeration)

### Follow-ups / TODOs
- Register endpoint with Zod validation + password hashing + session creation
- Seed data script for initial admin/member accounts
- Email verification flow (optional)
- Rate limiting on `/api/auth/login`
- Refresh-token rotation (optional improvement)

## 2026-12-30 — branch `feat/booking-concurrency`

### Summary
- Booking POST hardened for concurrency: single ACID transaction at READ COMMITTED with `SELECT ... FOR UPDATE` on the class row (serializes bookings per class only), all domain checks inside the transaction (exists, scheduled, future start, active membership covering the class date, no existing confirmed booking), fast commit, no external calls inside the transaction.
- Partial unique index `bookings_user_class_active_idx` on `(user_id, class_id) WHERE status <> 'cancelled'` is the DB final backstop; unique violation (23505) is mapped to a clean 409 domain error, never a 500.
- Cancellation keeps the same lock discipline (lock class row, then update booking) and is idempotent (already-cancelled returns 200 with the booking).
- **Idempotency keys:** `Idempotency-Key` header accepted on POST /api/bookings. Records (`key`, `userId`, payload hash, response status/body, state) stored in the new `idempotency_keys` PostgreSQL table. Replayed key with same payload returns the stored response; different payload → 422 mismatch; in-flight key → second request waits and returns the same result. Record is written in the same transaction as the booking, so a committed booking never lacks its idempotency record.
- Comment in code explains why `FOR UPDATE` was chosen over SERIALIZABLE retries (no retry storms / deadlock aborts under load, only per-class serialization) and over an atomic counter (audit-trail friendly, no counter drift).
- Quality gates: `pnpm verify` passes (lint 0 errors, typecheck clean, 35 unit tests green).

### Test Checklist
- **ADMIN:**
  - [ ] Admin sees all bookings in GET /api/bookings (no ownership filter)
  - [ ] Admin booking flow follows the same capacity + idempotency rules as members
- **TRAINER:**
  - [ ] Trainer cannot create/cancel bookings (`can(user, 'bookings:create')` is member-only)
- **MEMBER:**
  - [ ] **Rapid double-click / duplicate request test:** book the same class twice immediately (two identical POSTs); exactly one booking row is created and both requests return the same booking payload (second returns the stored idempotent response, not a 409)
  - [ ] 10 concurrent members race for the last seat: exactly 1 success (201), 9 clean `Class is full` 409s, zero 500s, confirmed bookings == capacity
  - [ ] 5 concurrent requests from the same member with the same Idempotency-Key: 1 booking row in DB, all 5 responses identical
  - [ ] Reuse an Idempotency-Key with a different body → 422 key-reuse mismatch, no booking created
  - [ ] Cancel is idempotent: cancelling an already-cancelled booking returns 200 with the booking
  - [ ] Cancel + re-book: after cancellation a new booking row is created (cancelled row kept as history)
  - [ ] Membership gating: no active membership covering the class date → 403
  - [ ] Past / completed / non-existent class → 400 / 400 / 404 respectively
- **Unauthenticated:**
  - [ ] POST /api/bookings without session → 401; DELETE likewise
  - [ ] Cross-user booking ID in DELETE → 404 (ownership enforced in WHERE clause)

### Follow-ups / TODOs
- Apply migration `0004_idempotency_table.sql` (idempotency_keys table) to dev/prod databases — **done** (verified table exists in dev DB, migration file present)
- Idempotency record expiry/cleanup job — **done**: `app/api/cron/cleanup-idempotency/route.ts` deletes `completed`/`failed` keys older than 30 days, protected by `CRON_SECRET` header; completion transition fixed in POST (route.ts inserts `completed` with `completedAt`); migration `0005_idempotency_cleanup.sql` backfills `completed_at`; 3 new tests pass
- Rate limiting on POST /api/bookings (beyond idempotency) — **done**: `checkRateLimit` (reuses `lib/auth/rateLimit.ts`) per-user, 30 req/min; returns 429 `Too many booking attempts`; 4 new tests (1 route + 3 rateLimit unit); 45 tests pass
- UI: booking flow with prototype theme + auth integration — **done**: `/login` (login/register toggle, PULSE dark theme), `/` schedule (day tabs, spots badges, protected via `requirePageUser`), `/book/[classId]` confirm (idempotency key per attempt, 409/429/403/401/400/422 handling, "You're booked!" state), `/bookings` list with cancel. New APIs: `GET /api/auth/me`, `GET /api/classes`, `GET /api/classes/[id]`. Shared data helper `lib/classes.ts`. **Fixed pre-existing login bug**: `verify(password, hash)` args were swapped in `app/api/auth/login/route.ts` (login returned 500 for every real password). Verified live: login → me/classes → POST booking with idempotency key → booked state renders.
- Route tests for new APIs — **done**: `app/api/auth/me/route.test.ts` (4), `app/api/classes/route.test.ts` (6), `app/api/classes/[id]/route.test.ts` (5) — happy path, 401 unauthenticated, 400 invalid uuid, 404 not found, 500 error path, user scoping. Added try/catch error handling to both classes routes. `pnpm verify`: **60 tests pass**, 0 lint errors, typecheck clean.