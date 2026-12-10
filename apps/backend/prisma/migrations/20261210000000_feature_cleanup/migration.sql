-- Feature clean-up (one migration). Every statement is guarded so that the
-- file can run again on a database it has already changed.
--
-- What it does to existing data:
--   * WaterfallHistory: retired. Item amount history now comes from
--     ItemAmountPeriod. Before the table is dropped, its rows are checked:
--       - rows whose item no longer exists are deleted (nothing can show them);
--       - rows already represented by a period of the same item (a period
--         covering the row's date with the same amount) are deleted;
--       - if any row is left, the migration stops with an error and changes
--         nothing, because turning those values into periods would change
--         cashflow and forecast figures. Such rows need a decision first.
--   * Drops the data of the removed purchases planner (PurchaseItem, the
--     PurchasePriority / PurchaseStatus enums and PlannerYearBudget's
--     purchaseBudget column; the gift budget in that table is kept), of the
--     removed review wizard (ReviewSession) and of the removed undo-import
--     route (import_backups, the pre-import copies it restored from).
--   * Snapshots, including named ones, are kept unchanged.

DO $$
DECLARE
  remaining integer;
BEGIN
  IF to_regclass('"WaterfallHistory"') IS NOT NULL THEN
    -- Rows for items that no longer exist.
    DELETE FROM "WaterfallHistory" h
    WHERE NOT EXISTS (SELECT 1 FROM "IncomeSource" i WHERE i.id = h."itemId")
      AND NOT EXISTS (SELECT 1 FROM "CommittedItem" c WHERE c.id = h."itemId")
      AND NOT EXISTS (SELECT 1 FROM "DiscretionaryItem" d WHERE d.id = h."itemId");

    -- Rows a period of the same item already records.
    DELETE FROM "WaterfallHistory" h
    WHERE EXISTS (
      SELECT 1 FROM item_amount_periods p
      WHERE p."itemId" = h."itemId"
        AND p."itemType" = h."itemType"
        AND p."startDate" <= h."recordedAt"::date
        AND (p."endDate" IS NULL OR p."endDate" >= h."recordedAt"::date)
        AND abs(p.amount - h.value) < 0.005
    );

    SELECT count(*) INTO remaining FROM "WaterfallHistory";
    IF remaining > 0 THEN
      RAISE EXCEPTION
        'WaterfallHistory has % row(s) that no amount period represents; not dropping it. Decide what to keep before re-running this migration.',
        remaining;
    END IF;

    DROP TABLE "WaterfallHistory";
  END IF;
END $$;

-- ─── Removed features ───────────────────────────────────────────────────────

DROP TABLE IF EXISTS "PurchaseItem";
DROP TYPE IF EXISTS "PurchasePriority";
DROP TYPE IF EXISTS "PurchaseStatus";
ALTER TABLE "PlannerYearBudget" DROP COLUMN IF EXISTS "purchaseBudget";
DROP TABLE IF EXISTS "ReviewSession";
DROP TABLE IF EXISTS "import_backups";
