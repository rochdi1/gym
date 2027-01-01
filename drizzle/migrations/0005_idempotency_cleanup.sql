-- 0005_idempotency_cleanup.sql
-- Backfill completed_at for existing completed/failed rows so cleanup can age them out.
-- In-flight pending keys are untouched (they must survive retries).
UPDATE idempotency_keys
SET completed_at = now()
WHERE status IN ('completed', 'failed') AND completed_at IS NULL;

-- Document the cleanup policy on the column.
COMMENT ON COLUMN idempotency_keys.completed_at IS 'Timestamp when the key reached completed/failed. Cleanup deletes these after 30 days.';