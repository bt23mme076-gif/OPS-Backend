ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "cohort" varchar(50);
-- Archive the first intern cycle: everyone who left before the Dec 2026 hiring round
UPDATE "users" SET "cohort" = 'Phase 1'
  WHERE "cohort" IS NULL AND "role" IN ('INTERN', 'MANAGER') AND "status" IN ('ALUMNI', 'INACTIVE');
-- Phase 1 notifications are kept but no longer count as unread
UPDATE "notifications" SET "is_read" = true WHERE "is_read" = false;
