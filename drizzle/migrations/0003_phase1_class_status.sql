-- Add 'active' and 'completed' values to class_status enum
ALTER TYPE "public"."class_status" AS ENUM('scheduled', 'active', 'completed');

-- Add COMMENT ON INDEX for gym_classes_class_status_idx
COMMENT ON INDEX "gym_classes_class_status_idx" IS 'Serves class status filter values (scheduled, active, completed)';