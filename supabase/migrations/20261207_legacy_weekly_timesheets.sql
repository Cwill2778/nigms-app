-- ==============================================================================
-- Migration: 20261207_legacy_weekly_timesheets.sql
-- Description:
--   1. Create dedicated public.legacy_timesheets table for grandfathered /
--      legacy hourly clients (without modifying any existing tables).
--   2. Enable RLS:
--        - admin_profiles staff: FOR ALL
--        - Authenticated homeowners: FOR SELECT on their own finalized/paid
--          timesheets.
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.legacy_timesheets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  timesheet_code TEXT UNIQUE NOT NULL,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  template_mode TEXT NOT NULL DEFAULT 'standard' CHECK (template_mode IN ('standard', 'client')),
  cycle_label TEXT NOT NULL DEFAULT 'Weekday',
  week_ending DATE NOT NULL,
  contractor_name TEXT DEFAULT 'Charles Willis',
  contractor_phone TEXT DEFAULT '(706) 844-8059',
  office_phone TEXT DEFAULT '(706) 237-8184',
  billing_email TEXT DEFAULT 'billing@naileditpropertysolutions.com',
  entries JSONB NOT NULL DEFAULT '[]'::jsonb,
  adjustments JSONB NOT NULL DEFAULT '[]'::jsonb,
  hourly_rate NUMERIC(10,2) NOT NULL DEFAULT 0,
  total_hours NUMERIC(10,2) NOT NULL DEFAULT 0,
  gross_pay NUMERIC(10,2) NOT NULL DEFAULT 0,
  net_total NUMERIC(10,2) NOT NULL DEFAULT 0,
  payment_method TEXT DEFAULT 'Check',
  check_image_path TEXT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'finalized', 'paid')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_legacy_timesheets_customer_week
  ON public.legacy_timesheets (customer_id, week_ending DESC);

ALTER TABLE public.legacy_timesheets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff full access legacy_timesheets" ON public.legacy_timesheets;
CREATE POLICY "Staff full access legacy_timesheets"
  ON public.legacy_timesheets
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.admin_profiles ap
      WHERE ap.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.admin_profiles ap
      WHERE ap.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Clients read own finalized legacy_timesheets" ON public.legacy_timesheets;
CREATE POLICY "Clients read own finalized legacy_timesheets"
  ON public.legacy_timesheets
  FOR SELECT
  TO authenticated
  USING (
    status IN ('finalized', 'paid')
    AND customer_id IN (
      SELECT c.id FROM public.customers c
      WHERE c.auth_user_id = auth.uid()
    )
  );

COMMIT;
