-- ==============================================================================
-- Migration: 20261207_grandfathered_client_rates.sql
-- Description:
--   1. Add grandfathered/custom hourly rate columns to public.customers.
--   2. Add non-negative check constraint on custom_hourly_rate.
--   3. Add safe SECURITY DEFINER RPC get_my_legacy_rate_status() so /dashboard
--      can display a "Legacy Member Rate Active" badge without exposing
--      grandfathered_note or admin-only fields.
-- ==============================================================================

BEGIN;

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS is_grandfathered BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS custom_hourly_rate NUMERIC(10,2) NULL,
  ADD COLUMN IF NOT EXISTS grandfathered_note TEXT NULL,
  ADD COLUMN IF NOT EXISTS grandfathered_until DATE NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'customers_custom_hourly_rate_nonneg'
  ) THEN
    ALTER TABLE public.customers
      ADD CONSTRAINT customers_custom_hourly_rate_nonneg
      CHECK (custom_hourly_rate IS NULL OR custom_hourly_rate >= 0);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.get_my_legacy_rate_status()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.customers c
    WHERE c.auth_user_id = auth.uid()
      AND c.is_grandfathered = true
      AND c.custom_hourly_rate IS NOT NULL
      AND (
        c.grandfathered_until IS NULL
        OR c.grandfathered_until >= (now() AT TIME ZONE 'America/New_York')::date
      )
  );
$$;

REVOKE ALL ON FUNCTION public.get_my_legacy_rate_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_legacy_rate_status() TO authenticated;

COMMIT;
