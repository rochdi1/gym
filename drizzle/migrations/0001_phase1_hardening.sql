ALTER TABLE "users" ADD COLUMN "active" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "memberships" ALTER COLUMN "end_date" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_end_after_start" CHECK ("end_date" > "start_date");--> statement-breakpoint
CREATE UNIQUE INDEX "memberships_one_active_per_user_idx" ON "memberships" USING btree ("user_id") WHERE "status" = 'active';--> statement-breakpoint
ALTER TABLE "gym_classes" DROP COLUMN "instructor";--> statement-breakpoint
ALTER TABLE "gym_classes" ADD COLUMN "instructor" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "gym_classes" ADD CONSTRAINT "gym_classes_instructor_users_id_fk" FOREIGN KEY ("instructor") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_classes" ADD CONSTRAINT "gym_classes_starts_before_ends_at" CHECK ("starts_at" < "ends_at");--> statement-breakpoint
ALTER TABLE "gym_classes" ADD CONSTRAINT "gym_classes_capacity_positive" CHECK ("capacity" > 0);--> statement-breakpoint
ALTER TABLE "bookings" DROP CONSTRAINT "bookings_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" DROP CONSTRAINT "bookings_class_id_gym_classes_id_fk";--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_class_id_gym_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."gym_classes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ALTER COLUMN "status" SET DEFAULT 'confirmed';--> statement-breakpoint
UPDATE "bookings" SET "status" = 'confirmed' WHERE "status" = 'booked';--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_status_check" CHECK ("status" IN ('confirmed', 'cancelled'));--> statement-breakpoint
CREATE UNIQUE INDEX "users_lower_email_idx" ON "users" USING btree (lower("email"));--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_user_class_active_idx" ON "bookings" USING btree ("user_id", "class_id") WHERE "status" <> 'cancelled';