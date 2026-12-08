-- ==============================================================================
-- Migration: 20261207_fix_timesheet_history_sync.sql
-- Description:
--   Replace partial unique indexes on public.property_records with standard
--   UNIQUE constraints so PostgREST ON CONFLICT / upsert works cleanly without
--   42P10 errors (Postgres standard UNIQUE allows unlimited NULL rows).
-- ==============================================================================

BEGIN;

ALTER TABLE public.property_records
  ADD COLUMN IF NOT EXISTS source_invoice_id UUID NULL,
  ADD COLUMN IF NOT EXISTS source_timesheet_key TEXT NULL,
  ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'manual';

DROP INDEX IF EXISTS public.idx_property_records_source_invoice_id;
DROP INDEX IF EXISTS public.idx_property_records_source_timesheet_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'property_records_source_invoice_id_key'
  ) THEN
    ALTER TABLE public.property_records
      ADD CONSTRAINT property_records_source_invoice_id_key UNIQUE (source_invoice_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'property_records_source_timesheet_key_key'
  ) THEN
    ALTER TABLE public.property_records
      ADD CONSTRAINT property_records_source_timesheet_key_key UNIQUE (source_timesheet_key);
  END IF;
END $$;

COMMIT;
