---
name: feature-handoff
description: Generate a role-based manual test checklist and append a dated handoff entry to docs/handoff.md at the end of a feature-branch session.
version: 1.0.0
---

# Feature Handoff

Run at the end of a coding session on a `feat/*` branch (see `CLAUDE.md`).

## Behavior

1. **Preflight:** Confirm the current git branch is not `main` and that `pnpm verify` passes.
2. **Inspect Diff:** Run `git diff main...HEAD` (plus uncommitted changes) to identify modified route handlers, server actions, forms, and DB queries.
3. **Build Role-by-Role Test Checklist:** Cover changed behavior and permission boundaries for:
   - **ADMIN:** Admin-only actions and full-scope edge cases.
   - **TRAINER:** Trainer-scoped actions and forbidden admin actions.
   - **MEMBER:** Self-scoped actions and cross-user IDOR attempts.
   - **Unauthenticated:** Anonymous requests (flag any unprotected endpoint as a blocker).
4. **Update `docs/handoff.md`:** Append (never overwrite) a dated entry. Create the file with `# Handoff Log` first if missing:

   ```markdown
   ## YYYY-MM-DD — branch `feat/<short-description>`

   ### Summary
   - ...

   ### Test Checklist
   - **ADMIN:** [ ] ...
   - **TRAINER:** [ ] ...
   - **MEMBER:** [ ] ...
   - **Unauthenticated:** [ ] ...

   ### Follow-ups / TODOs
   - ...
   ```

## Reference

References CLAUDE.md's git workflow (feat branches, PRs only), quality gates (`pnpm lint`, `pnpm typecheck`, `pnpm test`), RBAC rules (server-side role checks), validation rules (Zod on all inputs), and IDOR prevention rules. Do not restate those rules in full.