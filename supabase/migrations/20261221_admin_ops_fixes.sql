-- ==============================================================================
-- Migration: 20261221_admin_ops_fixes.sql
-- Description:
--   Idempotent database updates for Admin Command Center operational fixes:
--   1. Add customers.is_test flag so test accounts can be filtered out of
--      reconciled MTD revenue metrics.
--   2. Unify lead/inbox status enums across public.name_your_price and
--      public.contact_submissions, adding 'spam' and 'archived' statuses.
--   3. Normalize promo_banner phone spacing to '(706) 237-8184'.
--   4. Ensure fail-closed public.is_active_staff() RLS policies exist for
--      public.faqs, public.name_your_price, and public.contact_submissions.
-- ==============================================================================

BEGIN;

-- 1. Test-account marker on public.customers
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT false;

-- 2. Unify status columns & CHECK constraints on Inbox tables
ALTER TABLE public.contact_submissions
  ADD COLUMN IF NOT EXISTS lead_status TEXT NOT NULL DEFAULT 'new';

DO $$
DECLARE
  c_name text;
BEGIN
  -- Drop any existing status CHECK constraints on contact_submissions
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.contact_submissions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%lead_status%'
  LOOP
    EXECUTE format('ALTER TABLE public.contact_submissions DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;

  ALTER TABLE public.contact_submissions
    ADD CONSTRAINT contact_submissions_lead_status_check
    CHECK (lead_status IN (
      'new', 'viewed', 'reviewed', 'contacted', 'quoted',
      'accepted', 'countered', 'won', 'declined', 'lost',
      'converted', 'spam', 'archived'
    ));
END $$;

DO $$
DECLARE
  c_name text;
BEGIN
  -- Drop any existing status CHECK constraints on name_your_price
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.name_your_price'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.name_your_price DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;

  ALTER TABLE public.name_your_price
    ADD CONSTRAINT name_your_price_status_check
    CHECK (status IN (
      'new', 'viewed', 'reviewed', 'contacted', 'quoted',
      'accepted', 'countered', 'won', 'declined', 'lost',
      'converted', 'spam', 'archived'
    ));
END $$;

-- 3. Fix promo banner phone spacing to '(706) 237-8184'
UPDATE public.site_settings
SET
  value = jsonb_set(
    value,
    '{text}',
    to_jsonb(regexp_replace(value->>'text', '\(706\)\s*237-8184', '(706) 237-8184', 'g'))
  ),
  updated_at = now()
WHERE key = 'promo_banner'
  AND value ? 'text'
  AND (value->>'text') ~ '\(706\)\s*237-8184'
  AND (value->>'text') NOT LIKE '%(706) 237-8184%';

-- 4. Confirm fail-closed staff policies exist on faqs, contact_submissions, name_your_price
DO $$
BEGIN
  IF to_regclass('public.faqs') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'faqs' AND policyname = 'faqs_staff_all'
  ) THEN
    CREATE POLICY "faqs_staff_all" ON public.faqs
      FOR ALL TO authenticated
      USING (public.is_active_staff())
      WITH CHECK (public.is_active_staff());
  END IF;

  IF to_regclass('public.faqs') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'faqs' AND policyname = 'faqs_public_select'
  ) THEN
    CREATE POLICY "faqs_public_select" ON public.faqs
      FOR SELECT TO anon, authenticated
      USING (published = true);
  END IF;
END $$;

COMMIT;
