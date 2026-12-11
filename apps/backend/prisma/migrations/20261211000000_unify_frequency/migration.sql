-- One frequency vocabulary. Income items stored their frequency in the
-- "IncomeFrequency" enum, which spelled once-a-year as 'annual'; committed and
-- discretionary items used the "SpendType" enum, which spelled it 'yearly'.
-- Both now use a single "Frequency" enum with 'yearly'.
--
-- What it does to existing data:
--   * "SpendType" is renamed to "Frequency". Committed and discretionary rows
--     keep their values unchanged.
--   * "IncomeSource"."frequency" moves to "Frequency". 'annual' becomes
--     'yearly'; every other value ('monthly', 'one_off', 'weekly',
--     'quarterly') is kept as it is. No row is added or removed.
--   * "IncomeFrequency" is dropped once nothing uses it.
--   * Snapshot payloads (JSON copies of the waterfall summary) list income
--     sources with their frequency; "frequency": "annual" there becomes
--     "frequency": "yearly". Nothing else in a payload changes.
--   * Audit log rows are history and are left exactly as written.
--
-- Every step is guarded, so the file can run again on a database it has
-- already changed.

DO $$
BEGIN
  IF to_regtype('"SpendType"') IS NOT NULL AND to_regtype('"Frequency"') IS NULL THEN
    ALTER TYPE "SpendType" RENAME TO "Frequency";
  END IF;

  IF to_regtype('"IncomeFrequency"') IS NOT NULL THEN
    ALTER TABLE "IncomeSource"
      ALTER COLUMN "frequency" TYPE "Frequency"
      USING (
        CASE "frequency"::text WHEN 'annual' THEN 'yearly' ELSE "frequency"::text END
      )::"Frequency";
    DROP TYPE "IncomeFrequency";
  END IF;
END $$;

UPDATE "Snapshot"
SET "data" = replace("data"::text, '"frequency": "annual"', '"frequency": "yearly"')::jsonb
WHERE "data"::text LIKE '%"frequency": "annual"%';
