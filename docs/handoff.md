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