-- ==============================================================================
-- Migration: 20261207_verified_history_auto_sync.sql
-- Description:
--   1. Add source tracking columns and partial unique indexes to
--      public.property_records so invoices and weekly timesheets auto-sync
--      verified property history cleanly without duplicates.
--   2. Disable client notifications on internal work_orders status updates so
--      internal work order details are never exposed in /dashboard notifications,
--      while keeping notifications for invoices, property_records, labor hours,
--      and live chat.
-- ==============================================================================

BEGIN;

-- 1. Disable internal work_orders status notification trigger for clients
DROP TRIGGER IF EXISTS trg_notify_client_work_order_status ON public.work_orders;

-- 2. Add auto-sync tracking columns to public.property_records
ALTER TABLE public.property_records
  ADD COLUMN IF NOT EXISTS source_invoice_id UUID NULL,
  ADD COLUMN IF NOT EXISTS source_timesheet_key TEXT NULL,
  ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'manual';

CREATE UNIQUE INDEX IF NOT EXISTS idx_property_records_source_invoice_id
  ON public.property_records (source_invoice_id)
  WHERE source_invoice_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_property_records_source_timesheet_key
  ON public.property_records (source_timesheet_key)
  WHERE source_timesheet_key IS NOT NULL;

COMMIT;
