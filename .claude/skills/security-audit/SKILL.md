---
name: security-audit
description: On-demand security review of a git diff or the codebase for RBAC, IDOR, Zod validation, concurrency, billing, Redis, and secret leaks.
version: 1.0.0
---

# Security Audit

## Behavior

1. **Scope:** If a diff is requested or uncommitted/branch changes exist, review changes against `main` (`git diff main`). Otherwise, scan all route handlers, server actions, and data-access modules.
2. **Core Architecture Checks (see `CLAUDE.md`):**
   - **Auth & RBAC:** Verify `HttpOnly` session validation and server-side role checks via `lib/auth/authorize.ts`. Flag client-trusted `role`, `userId`, or `tenantId`.
   - **Input & Output:** Ensure all external inputs (body, query, form data) use Zod schemas. Flag raw input spreads (mass assignment) and responses returning full DB rows, password hashes, or tokens.
   - **IDOR & SQL:** Verify ID lookups filter by ownership/role scope in the DB query (`where(and(...))`). Flag any raw SQL string concatenation.
3. **Gym Domain & Infrastructure Checks:**
   - **Concurrency & Billing:** Flag booking/payment mutations missing ACID transactions, row-level locks, idempotency keys, or unique constraints. Flag client-supplied prices/expiry dates, money stored as `float`, or expired/cancelled memberships still granting access.
   - **Redis:** Flag cache keys not scoped to user/role, missing TTLs, and missing rate limits on auth and QR check-in endpoints.
   - **Secrets:** Flag secrets in code/logs, `process.env` accessed without Zod validation, or sensitive vars exposed via `NEXT_PUBLIC_*`.
4. **Report Format:** Output findings strictly as:
   `file:line | severity (blocker|warn) | issue | suggested fix`
   Do **not** silently auto-fix — report first and apply fixes only when explicitly asked.
