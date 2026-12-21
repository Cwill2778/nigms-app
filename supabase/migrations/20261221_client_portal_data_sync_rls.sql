-- ==============================================================================
-- Migration: 20261221_client_portal_data_sync_rls.sql
-- Description:
--   1. Add optional occupancy_status column to public.customer_properties so
--      homeowners can store Occupied / Owner-Occupied / Vacant / Turnover status.
--   2. Add canonical SECURITY DEFINER helpers:
--        - public.get_my_customer_ids()
--        - public.get_my_portal_property_ids()
--        - public.resolve_my_portal_customer()
--      so every Client Portal tab resolves the same canonical customer identity
--      used by Notifications and Admin CRM (bridging auth.uid() <-> customers.id).
--   3. Add/update strict client-scoped SELECT RLS policies across:
--      customers, labor_hour_transactions, invoices, invoice_line_items,
--      payment_records, legacy_timesheets, customer_subscriptions,
--      billing_invoices, labor_block_purchases, customer_properties,
--      property_records, record_attachments, property_equipment, work_orders,
--      name_your_price, and client_notifications — while keeping every existing
--      staff public.is_active_staff() policy 100% intact.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. OPTIONAL OCCUPANCY STATUS COLUMN ON customer_properties
-- ------------------------------------------------------------------------------
ALTER TABLE public.customer_properties
  ADD COLUMN IF NOT EXISTS occupancy_status TEXT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'customer_properties_occupancy_status_check'
  ) THEN
    ALTER TABLE public.customer_properties
      ADD CONSTRAINT customer_properties_occupancy_status_check
      CHECK (
        occupancy_status IS NULL
        OR occupancy_status IN ('occupied', 'owner_occupied', 'tenant_occupied', 'vacant', 'turnover')
      );
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 2. CANONICAL IDENTITY HELPERS (SECURITY DEFINER, SET search_path = public)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_customer_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH my_ctx AS (
    SELECT
      auth.uid() AS uid,
      NULLIF(LOWER(BTRIM(COALESCE(
        auth.jwt()->>'email',
        (SELECT cp.email FROM public.customer_profiles cp WHERE cp.id = auth.uid() LIMIT 1),
        ''
      ))), '') AS norm_email,
      NULLIF(BTRIM(COALESCE(
        (SELECT cp.account_number FROM public.customer_profiles cp WHERE cp.id = auth.uid() LIMIT 1),
        ''
      )), '') AS acct_no
  )
  SELECT DISTINCT c.id
  FROM public.customers c
  CROSS JOIN my_ctx ctx
  WHERE ctx.uid IS NOT NULL
    AND (
      c.auth_user_id = ctx.uid
      OR c.id = ctx.uid
      OR (ctx.norm_email IS NOT NULL AND c.email IS NOT NULL AND LOWER(BTRIM(c.email)) = ctx.norm_email)
      OR (ctx.acct_no IS NOT NULL AND c.account_number IS NOT NULL AND BTRIM(c.account_number) = ctx.acct_no)
    );
$$;

GRANT EXECUTE ON FUNCTION public.get_my_customer_ids() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_portal_property_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH my_ctx AS (
    SELECT
      auth.uid() AS uid,
      NULLIF(LOWER(BTRIM(COALESCE(
        auth.jwt()->>'email',
        (SELECT cp.email FROM public.customer_profiles cp WHERE cp.id = auth.uid() LIMIT 1),
        ''
      ))), '') AS norm_email
  )
  SELECT DISTINCT p.id
  FROM public.customer_properties p
  CROSS JOIN my_ctx ctx
  WHERE ctx.uid IS NOT NULL
    AND (
      p.customer_id = ctx.uid
      OR p.customer_id IN (SELECT public.get_my_customer_ids())
      OR (
        ctx.norm_email IS NOT NULL
        AND p.customer_id IN (
          SELECT prof.id
          FROM public.customer_profiles prof
          WHERE prof.email IS NOT NULL
            AND LOWER(BTRIM(prof.email)) = ctx.norm_email
        )
      )
    );
$$;

GRANT EXECUTE ON FUNCTION public.get_my_portal_property_ids() TO authenticated;

-- Canonical self-healing resolver called by /dashboard on load
CREATE OR REPLACE FUNCTION public.resolve_my_portal_customer()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT;
  v_profile RECORD;
  v_crm RECORD;
  v_prop RECORD;
  v_norm_type TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_profile
  FROM public.customer_profiles
  WHERE id = v_uid
  LIMIT 1;

  v_email := NULLIF(LOWER(BTRIM(COALESCE(auth.jwt()->>'email', v_profile.email, ''))), '');

  -- Find canonical CRM customer record (prefer direct auth_user_id match, then email, then account_number)
  SELECT c.*
  INTO v_crm
  FROM public.customers c
  WHERE c.auth_user_id = v_uid
     OR (v_email IS NOT NULL AND c.email IS NOT NULL AND LOWER(BTRIM(c.email)) = v_email)
     OR (v_profile.account_number IS NOT NULL AND BTRIM(v_profile.account_number) <> '' AND c.account_number = v_profile.account_number)
  ORDER BY
    CASE WHEN c.auth_user_id = v_uid THEN 0 ELSE 1 END,
    CASE WHEN c.account_number IS NOT NULL AND BTRIM(c.account_number) <> '' THEN 0 ELSE 1 END,
    c.created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Link customers.auth_user_id if unlinked
  IF v_crm.auth_user_id IS NULL THEN
    UPDATE public.customers
    SET auth_user_id = v_uid
    WHERE id = v_crm.id
      AND auth_user_id IS NULL;
    v_crm.auth_user_id := v_uid;
  END IF;

  -- Keep customer_profiles account_number / stripe_customer_id synced when missing
  IF v_profile.id IS NOT NULL THEN
    UPDATE public.customer_profiles
    SET
      account_number = COALESCE(NULLIF(BTRIM(account_number), ''), v_crm.account_number),
      stripe_customer_id = COALESCE(NULLIF(BTRIM(stripe_customer_id), ''), v_crm.stripe_customer_id),
      first_name = COALESCE(NULLIF(BTRIM(first_name), ''), v_crm.first_name),
      last_name = COALESCE(NULLIF(BTRIM(last_name), ''), v_crm.last_name),
      phone = COALESCE(NULLIF(BTRIM(phone), ''), v_crm.phone)
    WHERE id = v_uid
      AND (
        NULLIF(BTRIM(account_number), '') IS NULL
        OR NULLIF(BTRIM(stripe_customer_id), '') IS NULL
        OR NULLIF(BTRIM(first_name), '') IS NULL
        OR NULLIF(BTRIM(last_name), '') IS NULL
        OR NULLIF(BTRIM(phone), '') IS NULL
      );
  END IF;

  -- Backfill auth_user_id on any notifications for this CRM customer
  IF to_regclass('public.client_notifications') IS NOT NULL THEN
    UPDATE public.client_notifications
    SET auth_user_id = v_uid
    WHERE customer_id = v_crm.id
      AND auth_user_id IS NULL;
  END IF;

  -- Sync any CRM properties owned by this customer into customer_properties if missing
  IF v_profile.id IS NOT NULL AND to_regclass('public.properties') IS NOT NULL THEN
    FOR v_prop IN
      SELECT p.*
      FROM public.properties p
      WHERE p.owner_id = v_crm.id
        AND COALESCE(p.status, 'active') <> 'archived'
      ORDER BY p.created_at ASC NULLS LAST, p.id ASC
    LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM public.customer_properties cp
        WHERE cp.customer_id = v_uid
          AND LOWER(BTRIM(COALESCE(cp.address_line1, ''))) = LOWER(BTRIM(COALESCE(v_prop.address_line_1, '')))
          AND LOWER(BTRIM(COALESCE(cp.unit_label, ''))) = LOWER(BTRIM(COALESCE(v_prop.unit_label, '')))
      ) THEN
        v_norm_type := CASE
          WHEN LOWER(COALESCE(v_prop.property_type, '')) IN ('multi_unit', 'multi-unit') THEN 'multi_unit'
          WHEN LOWER(COALESCE(v_prop.property_type, '')) = 'commercial' THEN 'commercial'
          ELSE 'residential'
        END;

        BEGIN
          INSERT INTO public.customer_properties (
            customer_id,
            label,
            address_line1,
            address_line2,
            city,
            state,
            zip,
            area,
            property_type,
            unit_label,
            building_name,
            year_built,
            square_footage,
            gate_code,
            notes,
            property_code,
            property_seq
          ) VALUES (
            v_uid,
            COALESCE(
              NULLIF(BTRIM(CONCAT_WS(' • ', NULLIF(BTRIM(v_prop.building_name), ''), NULLIF(BTRIM(v_prop.unit_label), ''))), ''),
              CASE WHEN v_norm_type = 'multi_unit' THEN 'Rental Unit' ELSE 'Primary' END
            ),
            COALESCE(NULLIF(BTRIM(v_prop.address_line_1), ''), 'Property'),
            v_prop.address_line_2,
            COALESCE(NULLIF(BTRIM(v_prop.city), ''), 'Rome'),
            COALESCE(NULLIF(BTRIM(v_prop.state), ''), 'GA'),
            COALESCE(NULLIF(BTRIM(v_prop.zip_code), ''), '30161'),
            v_prop.zone,
            v_norm_type,
            v_prop.unit_label,
            v_prop.building_name,
            v_prop.year_built,
            v_prop.square_footage,
            v_prop.gate_code,
            v_prop.notes,
            CASE
              WHEN v_prop.property_code IS NOT NULL
                   AND NOT EXISTS (SELECT 1 FROM public.customer_properties WHERE property_code = v_prop.property_code)
              THEN v_prop.property_code
              ELSE NULL
            END,
            v_prop.property_seq
          );
        EXCEPTION WHEN OTHERS THEN
          -- Never fail portal load due to a single property sync collision
          NULL;
        END;
      END IF;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'id', v_crm.id,
    'auth_user_id', v_crm.auth_user_id,
    'account_number', v_crm.account_number,
    'first_name', v_crm.first_name,
    'last_name', v_crm.last_name,
    'email', v_crm.email,
    'phone', v_crm.phone,
    'subscription_tier', v_crm.subscription_tier,
    'status', v_crm.status,
    'stripe_customer_id', v_crm.stripe_customer_id,
    'is_grandfathered', COALESCE(v_crm.is_grandfathered, false),
    'custom_hourly_rate', v_crm.custom_hourly_rate
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.resolve_my_portal_customer() TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. CLIENT-SCOPED SELECT RLS POLICIES (USING CANONICAL HELPERS)
--    All existing staff public.is_active_staff() policies remain untouched!
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  -- 3a. public.customers (missing client SELECT policy broke every CRM lookup + subquery policy!)
  IF to_regclass('public.customers') IS NOT NULL THEN
    ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Clients read own customer record" ON public.customers;
    CREATE POLICY "Clients read own customer record"
      ON public.customers
      FOR SELECT TO authenticated
      USING (id IN (SELECT public.get_my_customer_ids()));
  END IF;

  -- 3b. public.labor_hour_transactions (missing client SELECT policy hid credited labor hours!)
  IF to_regclass('public.labor_hour_transactions') IS NOT NULL THEN
    ALTER TABLE public.labor_hour_transactions ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Clients read own labor transactions" ON public.labor_hour_transactions;
    CREATE POLICY "Clients read own labor transactions"
      ON public.labor_hour_transactions
      FOR SELECT TO authenticated
      USING (
        customer_id = auth.uid()
        OR customer_id IN (SELECT public.get_my_customer_ids())
      );
  END IF;

  -- 3c. public.invoices
  IF to_regclass('public.invoices') IS NOT NULL THEN
    ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Clients read own CRM invoices" ON public.invoices;
    CREATE POLICY "Clients read own CRM invoices"
      ON public.invoices
      FOR SELECT TO authenticated
      USING (
        customer_id = auth.uid()
        OR customer_id IN (SELECT public.get_my_customer_ids())
      );
  END IF;

  -- 3d. public.invoice_line_items
  IF to_regclass('public.invoice_line_items') IS NOT NULL THEN
    ALTER TABLE public.invoice_line_items ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Clients read own CRM invoice line items" ON public.invoice_line_items;
    CREATE POLICY "Clients read own CRM invoice line items"
      ON public.invoice_line_items
      FOR SELECT TO authenticated
      USING (
        invoice_id IN (
          SELECT i.id FROM public.invoices i
          WHERE i.customer_id = auth.uid()
             OR i.customer_id IN (SELECT public.get_my_customer_ids())
        )
      );
  END IF;

  -- 3e. public.payment_records
  IF to_regclass('public.payment_records') IS NOT NULL THEN
    ALTER TABLE public.payment_records ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Clients read own payment_records" ON public.payment_records;
    CREATE POLICY "Clients read own payment_records"
      ON public.payment_records
      FOR SELECT TO authenticated
      USING (
        customer_id = auth.uid()
        OR customer_id IN (SELECT public.get_my_customer_ids())
      );
  END IF;

  -- 3f. public.legacy_timesheets
  IF to_regclass('public.legacy_timesheets') IS NOT NULL THEN
    ALTER TABLE public.legacy_timesheets ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Clients read own finalized legacy_timesheets" ON public.legacy_timesheets;
    CREATE POLICY "Clients read own finalized legacy_timesheets"
      ON public.legacy_timesheets
      FOR SELECT TO authenticated
      USING (
        status IN ('finalized', 'paid')
        AND (
          customer_id = auth.uid()
          OR customer_id IN (SELECT public.get_my_customer_ids())
        )
      );
  END IF;

  -- 3g. public.customer_subscriptions
  IF to_regclass('public.customer_subscriptions') IS NOT NULL THEN
    ALTER TABLE public.customer_subscriptions ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "customer_subscriptions_user_select" ON public.customer_subscriptions;
    CREATE POLICY "customer_subscriptions_user_select"
      ON public.customer_subscriptions
      FOR SELECT TO authenticated
      USING (
        customer_id = auth.uid()
        OR customer_id IN (SELECT public.get_my_customer_ids())
      );
  END IF;

  -- 3h. public.billing_invoices
  IF to_regclass('public.billing_invoices') IS NOT NULL THEN
    ALTER TABLE public.billing_invoices ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "billing_invoices_user_select" ON public.billing_invoices;
    CREATE POLICY "billing_invoices_user_select"
      ON public.billing_invoices
      FOR SELECT TO authenticated
      USING (
        customer_id = auth.uid()
        OR customer_id IN (SELECT public.get_my_customer_ids())
      );
  END IF;

  -- 3i. public.labor_block_purchases
  IF to_regclass('public.labor_block_purchases') IS NOT NULL THEN
    ALTER TABLE public.labor_block_purchases ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "labor_blocks_user_select" ON public.labor_block_purchases;
    CREATE POLICY "labor_blocks_user_select"
      ON public.labor_block_purchases
      FOR SELECT TO authenticated
      USING (
        customer_id = auth.uid()
        OR customer_id IN (SELECT public.get_my_customer_ids())
      );
  END IF;

  -- 3j. public.customer_properties
  IF to_regclass('public.customer_properties') IS NOT NULL THEN
    ALTER TABLE public.customer_properties ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "customer_properties_user_select" ON public.customer_properties;
    CREATE POLICY "customer_properties_user_select"
      ON public.customer_properties
      FOR SELECT TO authenticated
      USING (id IN (SELECT public.get_my_portal_property_ids()));
  END IF;

  -- 3k. public.property_records (The Vault)
  IF to_regclass('public.property_records') IS NOT NULL THEN
    ALTER TABLE public.property_records ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "property_records_customer_select" ON public.property_records;
    CREATE POLICY "property_records_customer_select"
      ON public.property_records
      FOR SELECT TO authenticated
      USING (property_id IN (SELECT public.get_my_portal_property_ids()));
  END IF;

  -- 3l. public.record_attachments
  IF to_regclass('public.record_attachments') IS NOT NULL THEN
    ALTER TABLE public.record_attachments ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "record_attachments_customer_select" ON public.record_attachments;
    CREATE POLICY "record_attachments_customer_select"
      ON public.record_attachments
      FOR SELECT TO authenticated
      USING (
        record_id IN (
          SELECT pr.id
          FROM public.property_records pr
          WHERE pr.property_id IN (SELECT public.get_my_portal_property_ids())
        )
      );
  END IF;

  -- 3m. public.property_equipment
  IF to_regclass('public.property_equipment') IS NOT NULL THEN
    ALTER TABLE public.property_equipment ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "property_equipment_customer_select" ON public.property_equipment;
    CREATE POLICY "property_equipment_customer_select"
      ON public.property_equipment
      FOR SELECT TO authenticated
      USING (property_id IN (SELECT public.get_my_portal_property_ids()));
  END IF;

  -- 3n. public.work_orders (client-facing service requests)
  IF to_regclass('public.work_orders') IS NOT NULL THEN
    ALTER TABLE public.work_orders ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "work_orders_customer_select" ON public.work_orders;
    CREATE POLICY "work_orders_customer_select"
      ON public.work_orders
      FOR SELECT TO authenticated
      USING (
        customer_id = auth.uid()
        OR customer_id IN (SELECT public.get_my_customer_ids())
        OR property_id IN (SELECT public.get_my_portal_property_ids())
      );
  END IF;

  -- 3o. public.name_your_price (case-insensitive email matching)
  IF to_regclass('public.name_your_price') IS NOT NULL THEN
    ALTER TABLE public.name_your_price ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "name_your_price_customer_select" ON public.name_your_price;
    CREATE POLICY "name_your_price_customer_select"
      ON public.name_your_price
      FOR SELECT TO authenticated
      USING (
        LOWER(BTRIM(COALESCE(customer_email, ''))) <> ''
        AND LOWER(BTRIM(COALESCE(customer_email, ''))) = LOWER(BTRIM(COALESCE(
          auth.jwt()->>'email',
          (SELECT email FROM public.customer_profiles WHERE id = auth.uid() LIMIT 1),
          ''
        )))
      );
  END IF;

  -- 3p. public.client_notifications (use canonical get_my_customer_ids())
  IF to_regclass('public.client_notifications') IS NOT NULL THEN
    ALTER TABLE public.client_notifications ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Clients read own notifications" ON public.client_notifications;
    CREATE POLICY "Clients read own notifications"
      ON public.client_notifications
      FOR SELECT TO authenticated
      USING (
        auth_user_id = auth.uid()
        OR customer_id IN (SELECT public.get_my_customer_ids())
      );

    DROP POLICY IF EXISTS "Clients mark own notifications read" ON public.client_notifications;
    CREATE POLICY "Clients mark own notifications read"
      ON public.client_notifications
      FOR UPDATE TO authenticated
      USING (
        auth_user_id = auth.uid()
        OR customer_id IN (SELECT public.get_my_customer_ids())
      )
      WITH CHECK (
        auth_user_id = auth.uid()
        OR customer_id IN (SELECT public.get_my_customer_ids())
      );
  END IF;
END $$;

COMMIT;
