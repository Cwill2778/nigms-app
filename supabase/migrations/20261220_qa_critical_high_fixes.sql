-- ==============================================================================
-- Migration: 20261220_qa_critical_high_fixes.sql
-- Description:
--   Combined idempotent schema & RLS fixes for QA Batch 1 (#1, #3, #7):
--   1. (#1) public.customer_subscriptions:
--        - Allow NULL property_id for account-level Stripe subscriptions
--        - Add UNIQUE (stripe_subscription_id) constraint for ON CONFLICT upsert
--        - Widen status CHECK constraint to cover all Stripe subscription states
--   2. (#3) public.work_orders:
--        - Add missing checklist, signoff_name, and signed_off_at columns
--   3. (#7) Revoked-staff RLS hardening:
--        - Enforce admin_profiles.is_active = true on legacy_timesheets and
--          payment_records staff policies
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. (#1) Fix public.customer_subscriptions constraints for Stripe upserts
-- ------------------------------------------------------------------------------
ALTER TABLE public.customer_subscriptions
  ALTER COLUMN property_id DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.customer_subscriptions'::regclass
      AND contype = 'u'
      AND pg_get_constraintdef(oid) = 'UNIQUE (stripe_subscription_id)'
  ) THEN
    ALTER TABLE public.customer_subscriptions
      ADD CONSTRAINT customer_subscriptions_stripe_subscription_id_key
      UNIQUE (stripe_subscription_id);
  END IF;
END $$;

DO $$
DECLARE
  v_conname TEXT;
BEGIN
  FOR v_conname IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.customer_subscriptions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.customer_subscriptions DROP CONSTRAINT IF EXISTS %I', v_conname);
  END LOOP;

  ALTER TABLE public.customer_subscriptions
    ADD CONSTRAINT customer_subscriptions_status_check
    CHECK (
      status IN (
        'active',
        'paused',
        'cancelled',
        'canceled',
        'past_due',
        'trialing',
        'incomplete',
        'incomplete_expired',
        'unpaid'
      )
    );
END $$;

-- ------------------------------------------------------------------------------
-- 2. (#3) Add missing field-sheet & PM columns to public.work_orders
-- ------------------------------------------------------------------------------
ALTER TABLE public.work_orders
  ADD COLUMN IF NOT EXISTS checklist JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS signoff_name TEXT,
  ADD COLUMN IF NOT EXISTS signed_off_at TIMESTAMPTZ;

-- ------------------------------------------------------------------------------
-- 3. (#7) Enforce is_active = true on legacy_timesheets & payment_records RLS
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.legacy_timesheets') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Staff full access legacy_timesheets" ON public.legacy_timesheets;
    CREATE POLICY "Staff full access legacy_timesheets"
      ON public.legacy_timesheets
      FOR ALL
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.admin_profiles ap
          WHERE ap.user_id = auth.uid()
            AND ap.is_active = true
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.admin_profiles ap
          WHERE ap.user_id = auth.uid()
            AND ap.is_active = true
        )
      );
  END IF;

  IF to_regclass('public.payment_records') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Staff full access payment_records" ON public.payment_records;
    CREATE POLICY "Staff full access payment_records"
      ON public.payment_records
      FOR ALL
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.admin_profiles ap
          WHERE ap.user_id = auth.uid()
            AND ap.is_active = true
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.admin_profiles ap
          WHERE ap.user_id = auth.uid()
            AND ap.is_active = true
        )
      );
  END IF;
END $$;

COMMIT;
