-- ==============================================================================
-- Migration: 20261221_field_mode_quote_approval_review.sql
-- Description:
--   1. Add bundled lump-sum quote approval + digital signature columns and
--      Field Tech Mode timestamp/status columns to public.work_orders.
--   2. Create public.private_feedback table with public INSERT RLS, fail-closed
--      is_active_staff() SELECT/UPDATE RLS, and owner notification trigger into
--      public.admin_activity_feed.
--   3. Create SECURITY DEFINER RPC public.approve_my_quote(p_record_id,
--      p_signer_name, p_signature_data) verifying ownership via canonical
--      get_my_customer_ids() / get_my_portal_property_ids().
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. QUOTE APPROVAL & FIELD TECH MODE COLUMNS ON public.work_orders
-- ------------------------------------------------------------------------------
ALTER TABLE public.work_orders
  ADD COLUMN IF NOT EXISTS quote_scope TEXT NULL,
  ADD COLUMN IF NOT EXISTS quote_exclusions TEXT NULL,
  ADD COLUMN IF NOT EXISTS quote_total_cents INTEGER NULL,
  ADD COLUMN IF NOT EXISTS quote_approved_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS quote_signer_name TEXT NULL,
  ADD COLUMN IF NOT EXISTS quote_signature_data TEXT NULL,
  ADD COLUMN IF NOT EXISTS quote_approval_status TEXT NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS field_status TEXT NULL,
  ADD COLUMN IF NOT EXISTS en_route_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS clocked_in_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS actual_hours NUMERIC(6, 2) NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'work_orders_quote_approval_status_check'
  ) THEN
    ALTER TABLE public.work_orders
      ADD CONSTRAINT work_orders_quote_approval_status_check
      CHECK (quote_approval_status IN ('draft', 'sent', 'approved', 'declined'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'work_orders_field_status_check'
  ) THEN
    ALTER TABLE public.work_orders
      ADD CONSTRAINT work_orders_field_status_check
      CHECK (field_status IS NULL OR field_status IN ('en_route', 'on_site', 'completed'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_work_orders_quote_approval_status
  ON public.work_orders (quote_approval_status)
  WHERE quote_approval_status IN ('sent', 'approved');

-- ------------------------------------------------------------------------------
-- 2. PRIVATE FEEDBACK TABLE (/review 1-3 STAR FUNNEL) + FAIL-CLOSED RLS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.private_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  customer_name TEXT NOT NULL,
  contact_info TEXT NOT NULL,
  message TEXT NOT NULL,
  source_page TEXT NOT NULL DEFAULT '/review',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'resolved')),
  admin_notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_private_feedback_created_at
  ON public.private_feedback (created_at DESC);

ALTER TABLE public.private_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can submit private feedback" ON public.private_feedback;
CREATE POLICY "Public can submit private feedback"
  ON public.private_feedback
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Active staff can read private feedback" ON public.private_feedback;
CREATE POLICY "Active staff can read private feedback"
  ON public.private_feedback
  FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

DROP POLICY IF EXISTS "Active staff can update private feedback" ON public.private_feedback;
CREATE POLICY "Active staff can update private feedback"
  ON public.private_feedback
  FOR UPDATE
  TO authenticated
  USING (public.is_active_staff())
  WITH CHECK (public.is_active_staff());

-- Notify owner in Live Ops / Admin Activity Feed on every private feedback submission
CREATE OR REPLACE FUNCTION public.log_private_feedback_activity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF to_regclass('public.admin_activity_feed') IS NOT NULL THEN
    INSERT INTO public.admin_activity_feed (
      event_type,
      title,
      subtitle,
      metadata
    ) VALUES (
      'lead_submitted',
      'Private Review Feedback (' || NEW.rating || '★): ' || COALESCE(NULLIF(BTRIM(NEW.customer_name), ''), 'Client'),
      LEFT(COALESCE(NEW.message, 'Direct private feedback submitted via /review'), 140),
      jsonb_build_object(
        'source', 'private_feedback',
        'feedback_id', NEW.id,
        'rating', NEW.rating,
        'contact_info', NEW.contact_info
      )
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_private_feedback_activity ON public.private_feedback;
CREATE TRIGGER trg_log_private_feedback_activity
  AFTER INSERT ON public.private_feedback
  FOR EACH ROW
  EXECUTE FUNCTION public.log_private_feedback_activity();

-- ------------------------------------------------------------------------------
-- 3. SECURE CLIENT ONE-TAP QUOTE APPROVAL & DIGITAL SIGNATURE RPC
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approve_my_quote(
  p_record_id UUID,
  p_signer_name TEXT,
  p_signature_data TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_wo RECORD;
  v_signer TEXT := BTRIM(COALESCE(p_signer_name, ''));
  v_sig TEXT := BTRIM(COALESCE(p_signature_data, ''));
  v_now TIMESTAMPTZ := now();
  v_is_owner BOOLEAN := false;
  v_crm_customer_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF v_signer = '' THEN
    RAISE EXCEPTION 'Please enter your full name to sign this estimate.';
  END IF;

  IF v_sig = '' THEN
    RAISE EXCEPTION 'A digital signature is required to approve this estimate.';
  END IF;

  SELECT * INTO v_wo
  FROM public.work_orders
  WHERE id = p_record_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Estimate record not found.';
  END IF;

  -- Verify strict ownership using canonical client identity helpers
  v_is_owner := (
    v_wo.customer_id = v_uid
    OR v_wo.customer_id IN (SELECT public.get_my_customer_ids())
    OR (
      v_wo.property_id IS NOT NULL
      AND v_wo.property_id IN (SELECT public.get_my_portal_property_ids())
    )
  );

  IF NOT v_is_owner THEN
    RAISE EXCEPTION 'Not authorized to approve this estimate.';
  END IF;

  IF v_wo.quote_approval_status = 'approved' THEN
    RETURN jsonb_build_object(
      'id', v_wo.id,
      'quote_approval_status', v_wo.quote_approval_status,
      'quote_approved_at', v_wo.quote_approved_at,
      'quote_signer_name', v_wo.quote_signer_name,
      'status', v_wo.status::TEXT
    );
  END IF;

  IF v_wo.quote_approval_status IS DISTINCT FROM 'sent' THEN
    RAISE EXCEPTION 'This estimate is not currently awaiting approval (status: %).', COALESCE(v_wo.quote_approval_status, 'draft');
  END IF;

  UPDATE public.work_orders
  SET
    quote_approval_status = 'approved',
    quote_approved_at = v_now,
    quote_signer_name = v_signer,
    quote_signature_data = v_sig,
    approved = true,
    status = 'scheduled'
  WHERE id = p_record_id;

  -- Resolve CRM customer ID for admin/client feeds
  SELECT c.id INTO v_crm_customer_id
  FROM public.customers c
  WHERE c.id = v_wo.customer_id
     OR c.auth_user_id = v_wo.customer_id
     OR c.auth_user_id = v_uid
  ORDER BY CASE WHEN c.id = v_wo.customer_id THEN 0 ELSE 1 END
  LIMIT 1;

  -- Record in Admin Activity Feed
  IF to_regclass('public.admin_activity_feed') IS NOT NULL THEN
    INSERT INTO public.admin_activity_feed (
      event_type,
      title,
      subtitle,
      amount_cents,
      customer_id,
      work_order_id,
      metadata
    ) VALUES (
      'work_order_updated',
      'Estimate Approved & Signed: ' || COALESCE(NULLIF(BTRIM(v_wo.title), ''), 'Bundled Service Estimate'),
      'Signed digitally by ' || v_signer,
      v_wo.quote_total_cents,
      COALESCE(v_crm_customer_id, v_wo.customer_id),
      v_wo.id,
      jsonb_build_object(
        'quote_approval_status', 'approved',
        'signer_name', v_signer,
        'approved_at', v_now
      )
    );
  END IF;

  -- Record client confirmation notification
  IF to_regclass('public.client_notifications') IS NOT NULL THEN
    INSERT INTO public.client_notifications (
      customer_id,
      auth_user_id,
      type,
      title,
      body,
      target_tab
    ) VALUES (
      v_crm_customer_id,
      v_uid,
      'system',
      'Estimate Approved & Signed',
      COALESCE(NULLIF(BTRIM(v_wo.title), ''), 'Your flat-rate estimate') || ' was signed by ' || v_signer || ' and moved to Scheduled.',
      'request'
    );
  END IF;

  RETURN jsonb_build_object(
    'id', v_wo.id,
    'quote_approval_status', 'approved',
    'quote_approved_at', v_now,
    'quote_signer_name', v_signer,
    'status', 'scheduled'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.approve_my_quote(UUID, TEXT, TEXT) TO authenticated;

COMMIT;
