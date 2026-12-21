-- ==============================================================================
-- Migration: 20261220_harden_admin_rls_fail_closed.sql
-- Description:
--   Fail-closed RBAC & RLS hardening across all admin tables, storage, and RPCs:
--   1. Make public.is_active_staff() and public.is_active_admin() the SOLE
--      source of truth for staff/admin permissions—removing the unsafe
--      customer_profiles.role, raw_user_meta_data->>'role', and wildcard email
--      ('charles%', 'cwill2778%', '%@naileditpropertysolutions.com') bypasses
--      from public.get_my_role(), public.is_admin(), and public.is_staff().
--   2. Prevent clients from mutating customer_profiles.role via self-update RLS.
--   3. Idempotently drop any legacy auth.role() = 'authenticated' or overly
--      permissive public chat policies (001–019 / 20261016) if still present.
--   4. Update all staff RLS policies and admin_credit_labor_hours() RPC to
--      strictly enforce public.is_active_staff() / public.is_active_admin()
--      (requiring admin_profiles.user_id = auth.uid() AND is_active = true).
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. ENSURE admin_profiles.is_active EXISTS & HARDEN CENTRAL RBAC HELPERS
-- ------------------------------------------------------------------------------
ALTER TABLE public.admin_profiles
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.is_active_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.admin_profiles ap
      WHERE ap.user_id = auth.uid()
        AND ap.is_active = true
        AND LOWER(COALESCE(ap.role, '')) IN (
          'admin',
          'owner',
          'super_admin',
          'dispatcher',
          'technician',
          'worker'
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.admin_profiles ap
      WHERE ap.user_id = auth.uid()
        AND ap.is_active = true
        AND LOWER(COALESCE(ap.role, '')) IN ('admin', 'owner', 'super_admin')
    );
$$;

CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN 'anon'
    WHEN EXISTS (
      SELECT 1 FROM public.admin_profiles ap
      WHERE ap.user_id = auth.uid() AND ap.is_active = false
    ) THEN 'revoked'
    ELSE COALESCE(
      (
        SELECT LOWER(ap.role::text)
        FROM public.admin_profiles ap
        WHERE ap.user_id = auth.uid()
          AND ap.is_active = true
        LIMIT 1
      ),
      'client'
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_active_admin();
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_active_staff();
$$;

REVOKE ALL ON FUNCTION public.is_active_staff() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_staff() TO authenticated;

REVOKE ALL ON FUNCTION public.is_active_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_admin() TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

REVOKE ALL ON FUNCTION public.is_staff() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated;

-- ------------------------------------------------------------------------------
-- 2. HARDEN admin_profiles & customer_profiles SELF-UPDATE POLICIES
-- ------------------------------------------------------------------------------
ALTER TABLE public.admin_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_profiles_staff_read" ON public.admin_profiles;
DROP POLICY IF EXISTS "admin_profiles_read_own" ON public.admin_profiles;
CREATE POLICY "admin_profiles_read_own"
  ON public.admin_profiles
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_active_admin());

DROP POLICY IF EXISTS "admin_profiles_admin_all" ON public.admin_profiles;
CREATE POLICY "admin_profiles_admin_all"
  ON public.admin_profiles
  FOR ALL
  TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

-- Prevent clients from escalating customer_profiles.role via self-UPDATE
DO $$
BEGIN
  IF to_regclass('public.customer_profiles') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Customers can update own profile" ON public.customer_profiles;
    DROP POLICY IF EXISTS "Admin full access customer_profiles" ON public.customer_profiles;
    DROP POLICY IF EXISTS "customer_profiles_user_update" ON public.customer_profiles;
    CREATE POLICY "customer_profiles_user_update"
      ON public.customer_profiles
      FOR UPDATE
      TO authenticated
      USING (auth.uid() = id)
      WITH CHECK (
        auth.uid() = id
        AND LOWER(COALESCE(role, 'client')) = 'client'
      );

    DROP POLICY IF EXISTS "Staff manage customer_profiles" ON public.customer_profiles;
    CREATE POLICY "Staff manage customer_profiles"
      ON public.customer_profiles
      FOR ALL
      TO authenticated
      USING (public.is_active_staff())
      WITH CHECK (public.is_active_staff());
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 3. DROP ANY SURVIVING LEGACY auth.role() = 'authenticated' OR PERMISSIVE POLICIES
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.reviews') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin full access reviews" ON public.reviews;
  END IF;
  IF to_regclass('public.faqs') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin full access faqs" ON public.faqs;
  END IF;
  IF to_regclass('public.site_settings') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin full access settings" ON public.site_settings;
  END IF;
  IF to_regclass('public.page_visits') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin full access visits" ON public.page_visits;
  END IF;
  IF to_regclass('public.contact_submissions') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin full access contacts" ON public.contact_submissions;
  END IF;
  IF to_regclass('public.career_applications') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin full access careers" ON public.career_applications;
  END IF;
  IF to_regclass('public.scroll_depth') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin full access scroll depth" ON public.scroll_depth;
  END IF;
  IF to_regclass('public.click_events') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin full access click events" ON public.click_events;
  END IF;
  IF to_regclass('public.exit_events') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin full access exit events" ON public.exit_events;
  END IF;
  IF to_regclass('public.form_abandonment') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin full access form abandonment" ON public.form_abandonment;
  END IF;
  IF to_regclass('public.dwell_time') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin full access dwell time" ON public.dwell_time;
  END IF;
  IF to_regclass('public.lead_attribution') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin full access lead attribution" ON public.lead_attribution;
  END IF;
  IF to_regclass('public.name_your_price') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin full access name_your_price" ON public.name_your_price;
  END IF;
  IF to_regclass('public.push_subscriptions') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin full access push_subscriptions" ON public.push_subscriptions;
  END IF;
  IF to_regclass('public.property_equipment') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admins full access equipment" ON public.property_equipment;
  END IF;
  IF to_regclass('public.customer_properties') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin full access customer_properties" ON public.customer_properties;
  END IF;
  IF to_regclass('public.customer_subscriptions') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin full access customer_subscriptions" ON public.customer_subscriptions;
  END IF;
  IF to_regclass('public.chat_conversations') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin full access conversations" ON public.chat_conversations;
    DROP POLICY IF EXISTS "Anyone can read conversations" ON public.chat_conversations;
    DROP POLICY IF EXISTS "Anyone can update conversations" ON public.chat_conversations;
    DROP POLICY IF EXISTS "chat_conversations_public_select" ON public.chat_conversations;
    DROP POLICY IF EXISTS "chat_conversations_public_update" ON public.chat_conversations;
  END IF;
  IF to_regclass('public.chat_messages') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin full access messages" ON public.chat_messages;
    DROP POLICY IF EXISTS "Anyone can read messages" ON public.chat_messages;
    DROP POLICY IF EXISTS "chat_messages_public_select" ON public.chat_messages;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 4. ENFORCE public.is_active_staff() ON ALL ADMIN/STAFF TABLE POLICIES
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  -- admin_activity_feed
  IF to_regclass('public.admin_activity_feed') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admins can read activity feed" ON public.admin_activity_feed;
    DROP POLICY IF EXISTS "Staff read admin_activity_feed" ON public.admin_activity_feed;
    DROP POLICY IF EXISTS "Staff insert admin_activity_feed" ON public.admin_activity_feed;
    DROP POLICY IF EXISTS "Staff update admin_activity_feed" ON public.admin_activity_feed;

    CREATE POLICY "Staff read admin_activity_feed"
      ON public.admin_activity_feed
      FOR SELECT TO authenticated
      USING (public.is_active_staff());

    CREATE POLICY "Staff insert admin_activity_feed"
      ON public.admin_activity_feed
      FOR INSERT TO authenticated
      WITH CHECK (public.is_active_staff());

    CREATE POLICY "Staff update admin_activity_feed"
      ON public.admin_activity_feed
      FOR UPDATE TO authenticated
      USING (public.is_active_staff())
      WITH CHECK (public.is_active_staff());
  END IF;

  -- business_settings
  IF to_regclass('public.business_settings') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Staff manage business settings" ON public.business_settings;
    CREATE POLICY "Staff manage business settings"
      ON public.business_settings
      FOR ALL TO authenticated
      USING (public.is_active_staff())
      WITH CHECK (public.is_active_staff());
  END IF;

  -- chat_conversations
  IF to_regclass('public.chat_conversations') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Staff full access chat_conversations" ON public.chat_conversations;
    CREATE POLICY "Staff full access chat_conversations"
      ON public.chat_conversations
      FOR ALL TO authenticated
      USING (public.is_active_staff())
      WITH CHECK (public.is_active_staff());
  END IF;

  -- chat_messages
  IF to_regclass('public.chat_messages') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Staff full access chat_messages" ON public.chat_messages;
    CREATE POLICY "Staff full access chat_messages"
      ON public.chat_messages
      FOR ALL TO authenticated
      USING (public.is_active_staff())
      WITH CHECK (public.is_active_staff());
  END IF;

  -- client_notifications
  IF to_regclass('public.client_notifications') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Staff manage all client notifications" ON public.client_notifications;
    CREATE POLICY "Staff manage all client notifications"
      ON public.client_notifications
      FOR ALL TO authenticated
      USING (public.is_active_staff())
      WITH CHECK (public.is_active_staff());
  END IF;

  -- customer_properties
  IF to_regclass('public.customer_properties') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Staff manage customer_properties" ON public.customer_properties;
    CREATE POLICY "Staff manage customer_properties"
      ON public.customer_properties
      FOR ALL TO authenticated
      USING (public.is_active_staff())
      WITH CHECK (public.is_active_staff());
  END IF;

  -- customers
  IF to_regclass('public.customers') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admins can manage CRM customers" ON public.customers;
    CREATE POLICY "Admins can manage CRM customers"
      ON public.customers
      FOR ALL TO authenticated
      USING (public.is_active_staff())
      WITH CHECK (public.is_active_staff());
  END IF;

  -- invoices
  IF to_regclass('public.invoices') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admins manage invoices" ON public.invoices;
    CREATE POLICY "Admins manage invoices"
      ON public.invoices
      FOR ALL TO authenticated
      USING (public.is_active_staff())
      WITH CHECK (public.is_active_staff());
  END IF;

  -- invoice_line_items
  IF to_regclass('public.invoice_line_items') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admins manage invoice line items" ON public.invoice_line_items;
    CREATE POLICY "Admins manage invoice line items"
      ON public.invoice_line_items
      FOR ALL TO authenticated
      USING (public.is_active_staff())
      WITH CHECK (public.is_active_staff());
  END IF;

  -- labor_hour_transactions
  IF to_regclass('public.labor_hour_transactions') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admins can read labor transactions" ON public.labor_hour_transactions;
    CREATE POLICY "Admins can read labor transactions"
      ON public.labor_hour_transactions
      FOR SELECT TO authenticated
      USING (public.is_active_staff());
  END IF;

  -- legacy_timesheets
  IF to_regclass('public.legacy_timesheets') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Staff full access legacy_timesheets" ON public.legacy_timesheets;
    CREATE POLICY "Staff full access legacy_timesheets"
      ON public.legacy_timesheets
      FOR ALL TO authenticated
      USING (public.is_active_staff())
      WITH CHECK (public.is_active_staff());
  END IF;

  -- maintenance_schedules
  IF to_regclass('public.maintenance_schedules') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Staff manage maintenance schedules" ON public.maintenance_schedules;
    CREATE POLICY "Staff manage maintenance schedules"
      ON public.maintenance_schedules
      FOR ALL TO authenticated
      USING (public.is_active_staff())
      WITH CHECK (public.is_active_staff());
  END IF;

  -- payment_records
  IF to_regclass('public.payment_records') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Staff full access payment_records" ON public.payment_records;
    CREATE POLICY "Staff full access payment_records"
      ON public.payment_records
      FOR ALL TO authenticated
      USING (public.is_active_staff())
      WITH CHECK (public.is_active_staff());
  END IF;

  -- properties
  IF to_regclass('public.properties') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admins can manage CRM properties" ON public.properties;
    CREATE POLICY "Admins can manage CRM properties"
      ON public.properties
      FOR ALL TO authenticated
      USING (public.is_active_staff())
      WITH CHECK (public.is_active_staff());
  END IF;

  -- property_records
  IF to_regclass('public.property_records') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admins full access records" ON public.property_records;
    CREATE POLICY "Admins full access records"
      ON public.property_records
      FOR ALL TO authenticated
      USING (public.is_active_staff())
      WITH CHECK (public.is_active_staff());
  END IF;

  -- property_tenants
  IF to_regclass('public.property_tenants') IS NOT NULL THEN
    DROP POLICY IF EXISTS "property_tenants_staff_all" ON public.property_tenants;
    CREATE POLICY "property_tenants_staff_all"
      ON public.property_tenants
      FOR ALL TO authenticated
      USING (public.is_active_staff())
      WITH CHECK (public.is_active_staff());
  END IF;

  -- record_attachments
  IF to_regclass('public.record_attachments') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admins full access attachments" ON public.record_attachments;
    CREATE POLICY "Admins full access attachments"
      ON public.record_attachments
      FOR ALL TO authenticated
      USING (public.is_active_staff())
      WITH CHECK (public.is_active_staff());
  END IF;

  -- site_events
  IF to_regclass('public.site_events') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admins can read site events" ON public.site_events;
    CREATE POLICY "Admins can read site events"
      ON public.site_events
      FOR SELECT TO authenticated
      USING (public.is_active_staff());
  END IF;

  -- site_sessions
  IF to_regclass('public.site_sessions') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admins can read site sessions" ON public.site_sessions;
    CREATE POLICY "Admins can read site sessions"
      ON public.site_sessions
      FOR SELECT TO authenticated
      USING (public.is_active_staff());
  END IF;

  -- tech_presence
  IF to_regclass('public.tech_presence') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admins can read tech presence" ON public.tech_presence;
    DROP POLICY IF EXISTS "Admins can insert own tech presence" ON public.tech_presence;
    DROP POLICY IF EXISTS "Admins can update own tech presence" ON public.tech_presence;

    CREATE POLICY "Admins can read tech presence"
      ON public.tech_presence
      FOR SELECT TO authenticated
      USING (public.is_active_staff());

    CREATE POLICY "Admins can insert own tech presence"
      ON public.tech_presence
      FOR INSERT TO authenticated
      WITH CHECK (
        public.is_active_staff()
        AND EXISTS (
          SELECT 1 FROM public.admin_profiles ap
          WHERE ap.id = tech_presence.tech_id
            AND ap.user_id = auth.uid()
            AND ap.is_active = true
        )
      );

    CREATE POLICY "Admins can update own tech presence"
      ON public.tech_presence
      FOR UPDATE TO authenticated
      USING (
        public.is_active_staff()
        AND EXISTS (
          SELECT 1 FROM public.admin_profiles ap
          WHERE ap.id = tech_presence.tech_id
            AND ap.user_id = auth.uid()
            AND ap.is_active = true
        )
      )
      WITH CHECK (
        public.is_active_staff()
        AND EXISTS (
          SELECT 1 FROM public.admin_profiles ap
          WHERE ap.id = tech_presence.tech_id
            AND ap.user_id = auth.uid()
            AND ap.is_active = true
        )
      );
  END IF;
END $$;

-- Storage: tighten property-records staff policy to is_active_staff()
DROP POLICY IF EXISTS "Staff full access property-records storage" ON storage.objects;
CREATE POLICY "Staff full access property-records storage"
  ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'property-records' AND public.is_active_staff())
  WITH CHECK (bucket_id = 'property-records' AND public.is_active_staff());

-- ------------------------------------------------------------------------------
-- 5. HARDEN admin_credit_labor_hours() RPC TO REQUIRE is_active_admin()
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_credit_labor_hours(
  p_customer_id UUID,
  p_hours NUMERIC,
  p_reason TEXT,
  p_cost NUMERIC DEFAULT 0
)
RETURNS public.labor_hour_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID;
  v_account_number TEXT;
  v_prev_balance NUMERIC(8, 2) := 0;
  v_new_balance NUMERIC(8, 2);
  v_row public.labor_hour_transactions;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_active_admin() THEN
    RAISE EXCEPTION 'Forbidden: only active Admin users may credit labor hours';
  END IF;

  IF p_hours IS NULL OR p_hours <= 0 THEN
    RAISE EXCEPTION 'Hours to credit must be greater than zero';
  END IF;

  IF p_reason IS NULL OR BTRIM(p_reason) = '' THEN
    RAISE EXCEPTION 'Audit reason is required';
  END IF;

  SELECT account_number INTO v_account_number
  FROM public.customers
  WHERE id = p_customer_id
  FOR UPDATE;

  IF v_account_number IS NULL THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  SELECT COALESCE(SUM(hours_delta), 0) INTO v_prev_balance
  FROM public.labor_hour_transactions
  WHERE customer_id = p_customer_id;

  v_prev_balance := COALESCE(v_prev_balance, 0);
  v_new_balance := v_prev_balance + ROUND(p_hours, 2);

  INSERT INTO public.labor_hour_transactions (
    customer_id,
    account_number,
    transaction_type,
    hours_delta,
    cost_amount,
    running_balance,
    description,
    created_by
  ) VALUES (
    p_customer_id,
    v_account_number,
    'admin_credit',
    ROUND(p_hours, 2),
    COALESCE(ROUND(p_cost, 2), 0.00),
    v_new_balance,
    BTRIM(p_reason),
    v_caller_id
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_credit_labor_hours(UUID, NUMERIC, TEXT, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_credit_labor_hours(UUID, NUMERIC, TEXT, NUMERIC) TO authenticated;

COMMIT;
