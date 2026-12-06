-- ==============================================================================
-- Migration: 20261206_rls_and_search_path_hardening.sql
-- Description:
--   1. P1: Add SELECT RLS policy on public.labor_hour_transactions so
--      authenticated homeowners can read their own labor ledger rows.
--   2. P2: Harden public.handle_new_customer() with SET search_path = public.
-- ==============================================================================

BEGIN;

-- 1. Homeowner SELECT policy on public.labor_hour_transactions
ALTER TABLE public.labor_hour_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Clients read own labor transactions" ON public.labor_hour_transactions;
CREATE POLICY "Clients read own labor transactions"
  ON public.labor_hour_transactions
  FOR SELECT
  TO authenticated
  USING (
    customer_id IN (
      SELECT c.id FROM public.customers c
      WHERE c.auth_user_id = auth.uid()
         OR (c.email IS NOT NULL AND LOWER(c.email) = LOWER(COALESCE(auth.jwt()->>'email', '')))
    )
  );

-- 2. Harden handle_new_customer() search_path
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'handle_new_customer'
  ) THEN
    ALTER FUNCTION public.handle_new_customer() SET search_path = public;
  END IF;
END $$;

COMMIT;
