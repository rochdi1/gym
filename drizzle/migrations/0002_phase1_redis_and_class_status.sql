-- Sessions live in Redis now (opaque token cookie -> hash in Redis, TTL enforced there).
DROP TABLE "sessions";

-- users: case-insensitive uniqueness only; drop redundant case-sensitive unique constraint + plain index.
ALTER TABLE "users" DROP CONSTRAINT "users_email_unique";
DROP INDEX "users_email_idx";
DROP INDEX "users_lower_email_idx";
CREATE UNIQUE INDEX "users_email_ci_idx" ON "users" USING btree (lower("email"));

-- gym_classes: scheduled/cancelled status
CREATE TYPE "public"."class_status" AS ENUM('scheduled', 'cancelled');
ALTER TABLE "gym_classes" ADD COLUMN "status" "class_status" DEFAULT 'scheduled' NOT NULL;

-- Trainer's classes lookup
CREATE INDEX "gym_classes_instructor_idx" ON "gym_classes" USING btree ("instructor");

-- One-line comment per index naming the query it serves
COMMENT ON INDEX "users_email_ci_idx" IS 'Serves login: unique case-insensitive email lookup';
COMMENT ON INDEX "memberships_user_id_idx" IS 'Serves membership gating: fetch memberships by user_id';
COMMENT ON INDEX "gym_classes_starts_at_idx" IS 'Serves upcoming classes list (status = scheduled AND starts_at > now)';
COMMENT ON INDEX "gym_classes_instructor_idx" IS 'Serves a trainer''s classes (instructor = session user)';
COMMENT ON INDEX "bookings_user_id_idx" IS 'Serves list my bookings (user_id = session user)';
COMMENT ON INDEX "bookings_class_id_idx" IS 'Serves capacity count: confirmed bookings per class';
