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