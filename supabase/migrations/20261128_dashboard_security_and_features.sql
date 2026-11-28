-- ==============================================================================
-- Migration: 20261128_dashboard_security_and_features.sql
-- Description:
--   1. Secure SECURITY DEFINER RPCs for client quote approval/decline
--   2. Lock down property-records and nyp-attachments storage buckets (Signed URLs)
--   3. Align subscription_tiers ($49 Core, $129 Advanced, $199 Premier)
--   4. Add billing_invoices, labor_block_purchases, and property_seasonal_checklists
--   5. Enhance work_orders columns for arrival windows, warranty, and attachments
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. ENHANCE work_orders & name_your_price SCHEMA
-- ------------------------------------------------------------------------------
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS approved BOOLEAN DEFAULT false;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS client_decision_notes TEXT;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS arrival_window TEXT;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS warranty_days INTEGER DEFAULT 90;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS labor_hours NUMERIC(5,2) DEFAULT 0;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS diagnostic_credit_cents INTEGER DEFAULT 0;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS attachments JSONB DEFAULT '[]'::jsonb;

ALTER TABLE public.name_your_price ADD COLUMN IF NOT EXISTS client_notes TEXT;

ALTER TABLE public.customer_subscriptions ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT;
ALTER TABLE public.customer_subscriptions ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT;
ALTER TABLE public.customer_subscriptions ADD COLUMN IF NOT EXISTS current_period_end TIMESTAMPTZ;
ALTER TABLE public.customer_subscriptions ADD COLUMN IF NOT EXISTS cancel_at_period_end BOOLEAN DEFAULT false;

-- ------------------------------------------------------------------------------
-- 2. ALIGN subscription_tiers WITH PUBLIC PRICING ($49 / $129 / $199)
-- ------------------------------------------------------------------------------
INSERT INTO public.subscription_tiers (id, name, price_cents, discount_percent, dispatch_fee_waived, priority_level, included_labor_hours, description)
VALUES
  ('core', 'Core Tier', 4900, 5, false, 1, 0, 'Bi-annual safety & baseline property audit (2 visits/year) with verified service logs.'),
  ('advanced', 'Advanced Tier', 12900, 12, false, 2, 2.0, 'Quarterly seasonal turnover care (4 visits/year) with included maintenance labor and priority dispatch.'),
  ('premier', 'Premier Tier', 19900, 25, true, 3, 5.0, 'Monthly white-glove preventative care (12 visits/year), priority emergency dispatch, and 25% off extra repairs.')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  price_cents = EXCLUDED.price_cents,
  discount_percent = EXCLUDED.discount_percent,
  dispatch_fee_waived = EXCLUDED.dispatch_fee_waived,
  priority_level = EXCLUDED.priority_level,
  included_labor_hours = EXCLUDED.included_labor_hours,
  description = EXCLUDED.description;

-- ------------------------------------------------------------------------------
-- 3. SECURE QUOTE APPROVAL / DECLINE RPCs (SECURITY DEFINER)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approve_or_decline_work_order(
  p_work_order_id UUID,
  p_decision TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_wo RECORD;
  v_new_status TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_decision NOT IN ('approved', 'declined', 'revision_requested') THEN
    RAISE EXCEPTION 'Invalid decision: %', p_decision;
  END IF;

  SELECT * INTO v_wo
  FROM public.work_orders
  WHERE id = p_work_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Work order not found';
  END IF;

  IF v_wo.customer_id IS DISTINCT FROM v_uid AND NOT public.is_staff() THEN
    RAISE EXCEPTION 'Not authorized to update this work order';
  END IF;

  IF v_wo.status NOT IN ('pending_approval', 'estimate_sent', 'scheduled', 'submitted', 'pending', 'new') THEN
    RAISE EXCEPTION 'Work order is not in an approvable state (current: %)', v_wo.status;
  END IF;

  IF p_decision = 'approved' THEN
    v_new_status := 'scheduled';
    UPDATE public.work_orders
    SET
      status = v_new_status,
      approved = true,
      client_decision_notes = COALESCE(NULLIF(TRIM(p_notes), ''), client_decision_notes),
      technician_notes = COALESCE(technician_notes, 'Client approved quote digitally.')
    WHERE id = p_work_order_id;
  ELSE
    v_new_status := p_decision;
    UPDATE public.work_orders
    SET
      status = v_new_status,
      approved = false,
      client_decision_notes = NULLIF(TRIM(p_notes), '')
    WHERE id = p_work_order_id;
  END IF;

  RETURN jsonb_build_object('id', p_work_order_id, 'status', v_new_status);
END;
$$;

GRANT EXECUTE ON FUNCTION public.approve_or_decline_work_order(UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.approve_or_decline_nyp_counter(
  p_submission_id UUID,
  p_decision TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_user_email TEXT;
  v_sub RECORD;
  v_new_status TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_decision NOT IN ('approved', 'declined', 'revision_requested') THEN
    RAISE EXCEPTION 'Invalid decision: %', p_decision;
  END IF;

  SELECT email INTO v_user_email
  FROM public.customer_profiles
  WHERE id = v_uid
  LIMIT 1;

  SELECT * INTO v_sub
  FROM public.name_your_price
  WHERE id = p_submission_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quote submission not found';
  END IF;

  IF LOWER(COALESCE(v_sub.customer_email, '')) IS DISTINCT FROM LOWER(COALESCE(v_user_email, '')) AND NOT public.is_staff() THEN
    RAISE EXCEPTION 'Not authorized to update this quote';
  END IF;

  IF v_sub.status NOT IN ('countered', 'pending_approval') THEN
    RAISE EXCEPTION 'Quote is not awaiting client response (current: %)', v_sub.status;
  END IF;

  v_new_status := CASE WHEN p_decision = 'approved' THEN 'accepted' ELSE p_decision END;

  UPDATE public.name_your_price
  SET
    status = v_new_status,
    client_notes = NULLIF(TRIM(p_notes), '')
  WHERE id = p_submission_id;

  RETURN jsonb_build_object('id', p_submission_id, 'status', v_new_status);
END;
$$;

GRANT EXECUTE ON FUNCTION public.approve_or_decline_nyp_counter(UUID, TEXT, TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 4. BILLING INVOICES & DISCOUNTED LABOR BLOCK BALANCES
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.billing_invoices (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  stripe_invoice_id TEXT UNIQUE,
  invoice_number TEXT,
  description TEXT NOT NULL,
  amount_cents INTEGER NOT NULL DEFAULT 0,
  diagnostic_credit_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'paid',
  payment_method_label TEXT,
  invoice_pdf_url TEXT,
  billed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.billing_invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "billing_invoices_staff_all" ON public.billing_invoices;
CREATE POLICY "billing_invoices_staff_all" ON public.billing_invoices
  FOR ALL TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "billing_invoices_user_select" ON public.billing_invoices;
CREATE POLICY "billing_invoices_user_select" ON public.billing_invoices
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.labor_block_purchases (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  block_name TEXT NOT NULL,
  total_hours NUMERIC(5,2) NOT NULL,
  used_hours NUMERIC(5,2) NOT NULL DEFAULT 0,
  amount_cents INTEGER NOT NULL,
  stripe_session_id TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'active',
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '12 months'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.labor_block_purchases ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "labor_blocks_staff_all" ON public.labor_block_purchases;
CREATE POLICY "labor_blocks_staff_all" ON public.labor_block_purchases
  FOR ALL TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "labor_blocks_user_select" ON public.labor_block_purchases;
CREATE POLICY "labor_blocks_user_select" ON public.labor_block_purchases
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid());

-- ------------------------------------------------------------------------------
-- 5. SUPABASE-BACKED 4-SEASON CHECKLIST (PER PROPERTY)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.property_seasonal_checklists (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES public.customer_properties(id) ON DELETE CASCADE,
  season TEXT NOT NULL CHECK (season IN ('spring', 'summer', 'fall', 'winter')),
  item_id TEXT NOT NULL,
  completed BOOLEAN NOT NULL DEFAULT false,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (property_id, season, item_id)
);

ALTER TABLE public.property_seasonal_checklists ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "seasonal_checklists_staff_all" ON public.property_seasonal_checklists;
CREATE POLICY "seasonal_checklists_staff_all" ON public.property_seasonal_checklists
  FOR ALL TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "seasonal_checklists_user_all" ON public.property_seasonal_checklists;
CREATE POLICY "seasonal_checklists_user_all" ON public.property_seasonal_checklists
  FOR ALL TO authenticated
  USING (
    customer_id = auth.uid()
    AND property_id IN (SELECT id FROM public.customer_properties WHERE customer_id = auth.uid())
  )
  WITH CHECK (
    customer_id = auth.uid()
    AND property_id IN (SELECT id FROM public.customer_properties WHERE customer_id = auth.uid())
  );

-- ------------------------------------------------------------------------------
-- 6. LOCK DOWN STORAGE BUCKETS (PRIVATE + SIGNED URL ACCESS)
-- ------------------------------------------------------------------------------
UPDATE storage.buckets
SET public = false
WHERE id IN ('property-records', 'nyp-attachments');

DO $$
BEGIN
  DROP POLICY IF EXISTS "Public can read nyp attachments" ON storage.objects;
  DROP POLICY IF EXISTS "Give public access to property records bucket" ON storage.objects;
  DROP POLICY IF EXISTS "Authenticated users read own nyp attachments" ON storage.objects;
  DROP POLICY IF EXISTS "Authenticated users read own property records" ON storage.objects;
  DROP POLICY IF EXISTS "Authenticated users upload own work order photos" ON storage.objects;

  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'nyp-attachments') THEN
    CREATE POLICY "Authenticated users read own nyp attachments" ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'nyp-attachments'
        AND (
          public.is_staff()
          OR EXISTS (
            SELECT 1 FROM public.name_your_price nyp
            WHERE nyp.attachments @> to_jsonb(name::text)
              AND LOWER(nyp.customer_email) = LOWER((SELECT email FROM public.customer_profiles WHERE id = auth.uid() LIMIT 1))
          )
        )
      );
  END IF;

  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'property-records') THEN
    CREATE POLICY "Authenticated users read own property records" ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'property-records'
        AND (
          public.is_staff()
          OR ((storage.foldername(name))[1] = 'work-orders' AND (storage.foldername(name))[2] = auth.uid()::text)
          OR EXISTS (
            SELECT 1 FROM public.record_attachments ra
            JOIN public.property_records pr ON pr.id = ra.record_id
            JOIN public.customer_properties cp ON cp.id = pr.property_id
            WHERE ra.file_path = name
              AND cp.customer_id = auth.uid()
          )
        )
      );

    CREATE POLICY "Authenticated users upload own work order photos" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'property-records'
        AND (
          public.is_staff()
          OR ((storage.foldername(name))[1] = 'work-orders' AND (storage.foldername(name))[2] = auth.uid()::text)
        )
      );
  END IF;
END $$;

GRANT SELECT ON public.billing_invoices, public.labor_block_purchases TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.property_seasonal_checklists TO authenticated;

COMMIT;
