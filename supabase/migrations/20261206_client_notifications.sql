-- ==============================================================================
-- Migration: 20261206_client_notifications.sql
-- Description:
--   1. Create public.client_notifications table + indexes + strict RLS.
--   2. Add SECURITY DEFINER triggers on invoices, property_records, work_orders,
--      labor_hour_transactions, and chat_messages.
--   3. Update finalize_client_claim() to backfill auth_user_id on unclaimed
--      client_notifications when a client claims their portal.
--   4. Add public.client_notifications to supabase_realtime publication.
-- ==============================================================================

BEGIN;

-- 1. TABLE & INDEXES
CREATE TABLE IF NOT EXISTS public.client_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES public.customers(id) ON DELETE CASCADE,
  auth_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (
    type IN ('invoice_due', 'vault_record', 'work_order_update', 'labor_hours', 'chat_message', 'system')
  ),
  title TEXT NOT NULL,
  body TEXT,
  target_tab TEXT DEFAULT 'home' CHECK (target_tab IN ('home', 'vault', 'billing', 'request')),
  read_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_notifications_user_feed
  ON public.client_notifications (auth_user_id, read_at, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_client_notifications_customer
  ON public.client_notifications (customer_id, created_at DESC);

-- 2. RLS POLICIES
ALTER TABLE public.client_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Clients read own notifications" ON public.client_notifications;
CREATE POLICY "Clients read own notifications"
  ON public.client_notifications
  FOR SELECT
  TO authenticated
  USING (
    auth_user_id = auth.uid()
    OR customer_id IN (SELECT c.id FROM public.customers c WHERE c.auth_user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Clients mark own notifications read" ON public.client_notifications;
CREATE POLICY "Clients mark own notifications read"
  ON public.client_notifications
  FOR UPDATE
  TO authenticated
  USING (
    auth_user_id = auth.uid()
    OR customer_id IN (SELECT c.id FROM public.customers c WHERE c.auth_user_id = auth.uid())
  )
  WITH CHECK (
    auth_user_id = auth.uid()
    OR customer_id IN (SELECT c.id FROM public.customers c WHERE c.auth_user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Staff manage all client notifications" ON public.client_notifications;
CREATE POLICY "Staff manage all client notifications"
  ON public.client_notifications
  FOR ALL
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()));

-- 3. TRIGGERS FOR AUTOMATIC NOTIFICATIONS
-- 3a. Unpaid/sent invoice or payment link
CREATE OR REPLACE FUNCTION public.notify_client_invoice_due()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auth_uid UUID;
  v_should_notify BOOLEAN := false;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status IN ('sent', 'draft') AND COALESCE(NEW.total_due, 0) > 0 THEN
    v_should_notify := (NEW.status = 'sent' OR NEW.payment_url IS NOT NULL);
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'sent' AND (
    OLD.status IS DISTINCT FROM 'sent'
    OR (NEW.payment_url IS NOT NULL AND OLD.payment_url IS DISTINCT FROM NEW.payment_url)
  ) THEN
    v_should_notify := true;
  END IF;

  IF NOT v_should_notify THEN
    RETURN NEW;
  END IF;

  SELECT c.auth_user_id INTO v_auth_uid
  FROM public.customers c
  WHERE c.id = NEW.customer_id;

  INSERT INTO public.client_notifications (
    customer_id,
    auth_user_id,
    type,
    title,
    body,
    target_tab
  ) VALUES (
    NEW.customer_id,
    v_auth_uid,
    'invoice_due',
    'Invoice Ready: ' || COALESCE(NEW.invoice_number, 'Payment Due'),
    'Amount due: $' || TO_CHAR(COALESCE(NEW.total_due, 0), 'FM999999990.00') || '. Tap to view or pay online.',
    'billing'
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_client_invoice_due ON public.invoices;
CREATE TRIGGER trg_notify_client_invoice_due
  AFTER INSERT OR UPDATE OF status, payment_url ON public.invoices
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_client_invoice_due();

-- 3b. New Property History / Vault record
CREATE OR REPLACE FUNCTION public.notify_client_vault_record()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auth_uid UUID;
  v_crm_id UUID;
BEGIN
  SELECT cp.customer_id INTO v_auth_uid
  FROM public.customer_properties cp
  WHERE cp.id = NEW.property_id;

  IF v_auth_uid IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT c.id INTO v_crm_id
  FROM public.customers c
  WHERE c.auth_user_id = v_auth_uid
  LIMIT 1;

  INSERT INTO public.client_notifications (
    customer_id,
    auth_user_id,
    type,
    title,
    body,
    target_tab
  ) VALUES (
    v_crm_id,
    v_auth_uid,
    'vault_record',
    'New Vault Record: ' || COALESCE(NEW.service_type, 'Service Log'),
    LEFT(COALESCE(NEW.description, 'A new verified service record was added to your property Vault.'), 140),
    'vault'
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_client_vault_record ON public.property_records;
CREATE TRIGGER trg_notify_client_vault_record
  AFTER INSERT ON public.property_records
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_client_vault_record();

-- 3c. Work order status change
CREATE OR REPLACE FUNCTION public.notify_client_work_order_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_crm_id UUID;
  v_auth_uid UUID;
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status OR NEW.customer_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT c.id, c.auth_user_id
  INTO v_crm_id, v_auth_uid
  FROM public.customers c
  WHERE c.id = NEW.customer_id OR c.auth_user_id = NEW.customer_id
  LIMIT 1;

  IF v_auth_uid IS NULL AND v_crm_id IS NULL THEN
    v_auth_uid := NEW.customer_id;
  END IF;

  INSERT INTO public.client_notifications (
    customer_id,
    auth_user_id,
    type,
    title,
    body,
    target_tab
  ) VALUES (
    v_crm_id,
    v_auth_uid,
    'work_order_update',
    'Work Order ' || INITCAP(REPLACE(NEW.status::TEXT, '_', ' ')),
    COALESCE(NEW.title, 'Your service request status was updated.'),
    'request'
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_client_work_order_status ON public.work_orders;
CREATE TRIGGER trg_notify_client_work_order_status
  AFTER UPDATE OF status ON public.work_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_client_work_order_status();

-- 3d. Labor hours credited
CREATE OR REPLACE FUNCTION public.notify_client_labor_hours()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auth_uid UUID;
BEGIN
  IF COALESCE(NEW.hours_delta, 0) <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT c.auth_user_id INTO v_auth_uid
  FROM public.customers c
  WHERE c.id = NEW.customer_id;

  INSERT INTO public.client_notifications (
    customer_id,
    auth_user_id,
    type,
    title,
    body,
    target_tab
  ) VALUES (
    NEW.customer_id,
    v_auth_uid,
    'labor_hours',
    '+' || TO_CHAR(NEW.hours_delta, 'FM999990.##') || ' Labor Hours Credited',
    LEFT(COALESCE(NEW.description, 'Craftsman labor hours added to your account.'), 140),
    'billing'
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_client_labor_hours ON public.labor_hour_transactions;
CREATE TRIGGER trg_notify_client_labor_hours
  AFTER INSERT ON public.labor_hour_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_client_labor_hours();

-- 3e. Admin chat message to client
CREATE OR REPLACE FUNCTION public.notify_client_chat_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT;
  v_crm_id UUID;
  v_auth_uid UUID;
BEGIN
  IF NEW.sender <> 'admin' THEN
    RETURN NEW;
  END IF;

  SELECT cc.visitor_email INTO v_email
  FROM public.chat_conversations cc
  WHERE cc.id = NEW.conversation_id;

  IF v_email IS NULL OR BTRIM(v_email) = '' THEN
    RETURN NEW;
  END IF;

  SELECT c.id, c.auth_user_id
  INTO v_crm_id, v_auth_uid
  FROM public.customers c
  WHERE LOWER(c.email) = LOWER(BTRIM(v_email))
  LIMIT 1;

  IF v_crm_id IS NULL AND v_auth_uid IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.client_notifications (
    customer_id,
    auth_user_id,
    type,
    title,
    body,
    target_tab
  ) VALUES (
    v_crm_id,
    v_auth_uid,
    'chat_message',
    'New Message from Nailed It',
    LEFT(COALESCE(NEW.message, ''), 120),
    'request'
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_client_chat_message ON public.chat_messages;
CREATE TRIGGER trg_notify_client_chat_message
  AFTER INSERT ON public.chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_client_chat_message();

-- 4. BACKFILL auth_user_id IN finalize_client_claim(p_token)
CREATE OR REPLACE FUNCTION public.finalize_client_claim(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
  v_user_email TEXT;
  v_cust public.customers%ROWTYPE;
  v_prop RECORD;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT email INTO v_user_email FROM auth.users WHERE id = v_uid;

  IF p_token IS NOT NULL AND BTRIM(p_token) <> '' THEN
    SELECT * INTO v_cust
    FROM public.customers
    WHERE claim_token = BTRIM(p_token)
      AND (auth_user_id IS NULL OR auth_user_id = v_uid)
    LIMIT 1;
  END IF;

  IF v_cust.id IS NULL THEN
    SELECT * INTO v_cust
    FROM public.customers
    WHERE auth_user_id = v_uid
    LIMIT 1;
  END IF;

  IF v_cust.id IS NULL THEN
    RETURN jsonb_build_object('claimed', false, 'reason', 'invalid_or_already_claimed');
  END IF;

  UPDATE public.customers
  SET
    auth_user_id = v_uid,
    email = CASE
      WHEN (email IS NULL OR BTRIM(email) = '' OR email LIKE '%@no-email.local' OR email LIKE 'pending-%@%')
           AND v_user_email IS NOT NULL
      THEN v_user_email
      ELSE email
    END,
    claimed_at = COALESCE(claimed_at, now()),
    claim_token = NULL,
    updated_at = now()
  WHERE id = v_cust.id
  RETURNING * INTO v_cust;

  UPDATE public.client_notifications
  SET auth_user_id = v_uid
  WHERE customer_id = v_cust.id
    AND auth_user_id IS NULL;

  INSERT INTO public.customer_profiles (id, first_name, last_name, email, phone, account_number, stripe_customer_id, role)
  VALUES (
    v_uid,
    COALESCE(NULLIF(BTRIM(v_cust.first_name), ''), 'New'),
    COALESCE(NULLIF(BTRIM(v_cust.last_name), ''), 'Client'),
    COALESCE(v_user_email, v_cust.email),
    v_cust.phone,
    v_cust.account_number,
    v_cust.stripe_customer_id,
    'client'
  )
  ON CONFLICT (id) DO UPDATE SET
    first_name = CASE WHEN BTRIM(COALESCE(public.customer_profiles.first_name, '')) = '' THEN EXCLUDED.first_name ELSE public.customer_profiles.first_name END,
    last_name = CASE WHEN BTRIM(COALESCE(public.customer_profiles.last_name, '')) = '' THEN EXCLUDED.last_name ELSE public.customer_profiles.last_name END,
    email = COALESCE(EXCLUDED.email, public.customer_profiles.email),
    phone = COALESCE(public.customer_profiles.phone, EXCLUDED.phone),
    account_number = COALESCE(EXCLUDED.account_number, public.customer_profiles.account_number),
    stripe_customer_id = COALESCE(EXCLUDED.stripe_customer_id, public.customer_profiles.stripe_customer_id);

  FOR v_prop IN
    SELECT * FROM public.properties
    WHERE owner_id = v_cust.id OR customer_id = v_cust.id
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.customer_properties cp
      WHERE cp.customer_id = v_uid
        AND LOWER(BTRIM(cp.address_line1)) = LOWER(BTRIM(v_prop.address_line_1))
    ) THEN
      INSERT INTO public.customer_properties (
        customer_id,
        label,
        address_line1,
        address_line2,
        city,
        state,
        zip,
        area,
        notes
      ) VALUES (
        v_uid,
        COALESCE(NULLIF(BTRIM(v_prop.zone::TEXT), '') || ' Property', 'Primary'),
        v_prop.address_line_1,
        v_prop.address_line_2,
        COALESCE(NULLIF(BTRIM(v_prop.city), ''), 'Rome'),
        COALESCE(NULLIF(BTRIM(v_prop.state), ''), 'GA'),
        COALESCE(NULLIF(BTRIM(v_prop.zip_code), ''), '30161'),
        v_prop.zone::TEXT,
        v_prop.notes
      );
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'claimed', true,
    'customer_id', v_cust.id,
    'account_number', v_cust.account_number
  );
END;
$$;

-- 5. REALTIME PUBLICATION
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.client_notifications;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

COMMIT;
