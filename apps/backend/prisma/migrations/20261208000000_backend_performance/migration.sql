-- Backend performance (one migration). Every statement is guarded so that the
-- file can run again on a database it has already changed (IF [NOT] EXISTS,
-- and the backfill only fills columns that are still NULL).
--
-- What it does to existing data:
--   * Snapshot: adds five nullable totals columns and fills them from each
--     row's existing JSON payload. The payload itself is kept unchanged.
--   * Drops data that nothing reads: the "devices" table (no reader or writer),
--     users.two_factor_enabled / two_factor_secret (never set, only stripped
--     from responses) and HouseholdSettings.isaYearStartMonth / isaYearStartDay
--     (accepted by settings but never used: the ISA year is fixed at 6 April).
--   * Indexes only: drops redundant prefix indexes and the unused audit action
--     index; adds indexes for the retention purges and the sparkline read.

-- ─── Snapshot totals columns ────────────────────────────────────────────────

ALTER TABLE "Snapshot" ADD COLUMN IF NOT EXISTS "income" DOUBLE PRECISION;
ALTER TABLE "Snapshot" ADD COLUMN IF NOT EXISTS "committed" DOUBLE PRECISION;
ALTER TABLE "Snapshot" ADD COLUMN IF NOT EXISTS "discretionary" DOUBLE PRECISION;
ALTER TABLE "Snapshot" ADD COLUMN IF NOT EXISTS "surplus" DOUBLE PRECISION;
ALTER TABLE "Snapshot" ADD COLUMN IF NOT EXISTS "assetsTotal" DOUBLE PRECISION;

-- Backfill from the payload, reading the same fields the sparklines read:
--   income        = income.total
--   committed     = committed.monthlyTotal + committed.monthlyAvg12 (a missing
--                   part counts as 0; NULL when there is no committed object)
--   discretionary = discretionary.total
--   surplus       = surplus.amount
--   assetsTotal   = assetsTotal
-- Only JSON numbers are read; anything else leaves the column NULL, as the
-- sparkline skipped it before. COALESCE keeps any value already written.
UPDATE "Snapshot"
SET
  "income" = COALESCE("income",
    CASE WHEN jsonb_typeof("data" -> 'income' -> 'total') = 'number'
      THEN ("data" -> 'income' ->> 'total')::double precision END),
  "committed" = COALESCE("committed",
    CASE WHEN jsonb_typeof("data" -> 'committed') = 'object' THEN
      COALESCE(CASE WHEN jsonb_typeof("data" -> 'committed' -> 'monthlyTotal') = 'number'
        THEN ("data" -> 'committed' ->> 'monthlyTotal')::double precision END, 0)
      + COALESCE(CASE WHEN jsonb_typeof("data" -> 'committed' -> 'monthlyAvg12') = 'number'
        THEN ("data" -> 'committed' ->> 'monthlyAvg12')::double precision END, 0)
    END),
  "discretionary" = COALESCE("discretionary",
    CASE WHEN jsonb_typeof("data" -> 'discretionary' -> 'total') = 'number'
      THEN ("data" -> 'discretionary' ->> 'total')::double precision END),
  "surplus" = COALESCE("surplus",
    CASE WHEN jsonb_typeof("data" -> 'surplus' -> 'amount') = 'number'
      THEN ("data" -> 'surplus' ->> 'amount')::double precision END),
  "assetsTotal" = COALESCE("assetsTotal",
    CASE WHEN jsonb_typeof("data" -> 'assetsTotal') = 'number'
      THEN ("data" ->> 'assetsTotal')::double precision END)
WHERE "income" IS NULL
   OR "committed" IS NULL
   OR "discretionary" IS NULL
   OR "surplus" IS NULL
   OR "assetsTotal" IS NULL;

-- ─── Unused schema ──────────────────────────────────────────────────────────

DROP TABLE IF EXISTS "devices";
DROP TYPE IF EXISTS "DeviceType";
ALTER TABLE "users" DROP COLUMN IF EXISTS "two_factor_enabled";
ALTER TABLE "users" DROP COLUMN IF EXISTS "two_factor_secret";
ALTER TABLE "HouseholdSettings" DROP COLUMN IF EXISTS "isaYearStartMonth";
ALTER TABLE "HouseholdSettings" DROP COLUMN IF EXISTS "isaYearStartDay";

-- ─── Indexes ────────────────────────────────────────────────────────────────

-- Prefixes of a unique index or of a wider index, which serves the same queries.
DROP INDEX IF EXISTS "audit_logs_household_id_idx";       -- (household_id, created_at)
DROP INDEX IF EXISTS "item_amount_periods_itemType_itemId_idx"; -- unique (itemType, itemId, startDate)
DROP INDEX IF EXISTS "members_household_id_idx";          -- unique (household_id, user_id)
DROP INDEX IF EXISTS "GiftPerson_householdId_idx";        -- unique (householdId, name)
DROP INDEX IF EXISTS "GiftEvent_householdId_idx";         -- unique (householdId, name)
-- No query filters on action alone (security activity uses action <> ...).
DROP INDEX IF EXISTS "audit_logs_action_idx";

-- Daily retention purges.
CREATE INDEX IF NOT EXISTS "audit_logs_created_at_idx" ON "audit_logs"("created_at");
CREATE INDEX IF NOT EXISTS "refresh_tokens_expires_at_idx" ON "refresh_tokens"("expires_at");
CREATE INDEX IF NOT EXISTS "refresh_tokens_session_expires_at_idx" ON "refresh_tokens"("session_expires_at");

-- Financial-summary sparklines: newest auto-snapshots for one household.
CREATE INDEX IF NOT EXISTS "Snapshot_householdId_isAuto_createdAt_idx" ON "Snapshot"("householdId", "isAuto", "createdAt");
