# Gym Management System — Project Constitution

- **Stack:** Next.js 16 (App Router, root `app/` without `src/`), TypeScript (strict), PostgreSQL + Drizzle ORM, Redis, Docker Compose, `pnpm`.
- **Git:** Work only on `feat/<short-description>` branches created from latest `main`. PRs only. Never commit directly to `main`, never force-push, never rebase shared branches.
- **Quality gates:** Before any commit or PR, run `pnpm verify` (`pnpm lint && pnpm typecheck && pnpm test`); all must pass with zero errors. Claude runs these automatically without asking.
- **RBAC:** Roles are `ADMIN`, `TRAINER`, `MEMBER`. All role checks happen server-side via a single `lib/auth/authorize.ts` helper, never in client code or scattered inline checks.
- **Validation:** Parse every external input (API body, query params, form data) with a Zod schema before touching DB or business logic. Never trust raw TypeScript types.
- **IDOR prevention:** Every query fetching a resource by ID must filter by the requester's ownership/role scope at the DB level, e.g. `where(and(eq(table.id, id), eq(table.userId, session.userId)))`.
- **Database:** Schema lives in `drizzle/schema/`, migrations in `drizzle/migrations/`, seed data in `drizzle/seed/`. Schema changes require a migration file; never edit the DB manually.
- **Concurrency & Caching:** Use ACID transactions with row-level locking for class/slot bookings; use Redis caching and DB indexes for high-throughput QR check-ins.