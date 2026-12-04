-- ==============================================================================
-- Migration: 20261205_crm_auth_sync_new_badge.sql
-- Description:
--   1. Link public.customers to auth.users (auth_user_id) and add
--      admin_first_viewed_at / admin_first_viewed_by for "NEW" badge tracking.
--   2. Add SECURITY DEFINER trigger on auth.users to auto-sync new signups
--      into public.customers (skipping admin_profiles staff).
--   3. Idempotent backfill for all existing non-admin auth.users missing in CRM.
--   4. Verify/harden RLS for customers, properties, customer_properties,
--      property_records, record_attachments, and storage.objects (property-records).
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. ADD CRM TRACKING COLUMNS TO public.customers
-- ------------------------------------------------------------------------------
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS admin_first_viewed_at TIMESTAMPTZ NULL;

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS admin_first_viewed_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_customers_auth_user_id
  ON public.customers (auth_user_id);

CREATE INDEX IF NOT EXISTS idx_customers_unviewed
  ON public.customers (admin_first_viewed_at)
  WHERE admin_first_viewed_at IS NULL;

-- ------------------------------------------------------------------------------
-- 2. TRIGGER FUNCTION: sync_auth_user_to_crm() ON auth.users
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_auth_user_to_crm()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_staff BOOLEAN;
  v_email TEXT;
  v_full_name TEXT;
  v_first_name TEXT;
  v_last_name TEXT;
  v_phone TEXT;
  v_existing_id UUID;
BEGIN
  -- Skip staff/admin users
  SELECT EXISTS (
    SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = NEW.id
  ) INTO v_is_staff;

  IF v_is_staff OR LOWER(COALESCE(NEW.raw_user_meta_data->>'role', '')) IN ('admin', 'dispatcher', 'technician') THEN
    RETURN NEW;
  END IF;

  v_email := COALESCE(NULLIF(BTRIM(NEW.email), ''), NEW.id::TEXT || '@no-email.local');
  v_full_name := BTRIM(COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', ''));

  v_first_name := COALESCE(
    NULLIF(BTRIM(NEW.raw_user_meta_data->>'first_name'), ''),
    NULLIF(SPLIT_PART(v_full_name, ' ', 1), ''),
    'New'
  );

  v_last_name := COALESCE(
    NULLIF(BTRIM(NEW.raw_user_meta_data->>'last_name'), ''),
    CASE
      WHEN POSITION(' ' IN v_full_name) > 0
      THEN NULLIF(BTRIM(SUBSTRING(v_full_name FROM POSITION(' ' IN v_full_name) + 1)), '')
      ELSE NULL
    END,
    'Client'
  );

  v_phone := COALESCE(
    NULLIF(BTRIM(NEW.phone), ''),
    NULLIF(BTRIM(NEW.raw_user_meta_data->>'phone'), '')
  );

  SELECT id INTO v_existing_id
  FROM public.customers
  WHERE auth_user_id = NEW.id OR LOWER(email) = LOWER(v_email)
  ORDER BY (auth_user_id = NEW.id) DESC, created_at ASC
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.customers
    SET
      auth_user_id = COALESCE(auth_user_id, NEW.id),
      first_name = CASE WHEN BTRIM(COALESCE(first_name, '')) IN ('', 'New') THEN v_first_name ELSE first_name END,
      last_name = CASE WHEN BTRIM(COALESCE(last_name, '')) IN ('', 'Client') THEN v_last_name ELSE last_name END,
      phone = COALESCE(NULLIF(BTRIM(phone), ''), v_phone),
      updated_at = now()
    WHERE id = v_existing_id;
  ELSE
    INSERT INTO public.customers (
      auth_user_id,
      first_name,
      last_name,
      email,
      phone,
      role,
      status,
      subscription_tier,
      admin_first_viewed_at
    ) VALUES (
      NEW.id,
      v_first_name,
      v_last_name,
      v_email,
      v_phone,
      'homeowner',
      'lead',
      'none',
      NULL
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_crm ON auth.users;
CREATE TRIGGER on_auth_user_created_crm
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_auth_user_to_crm();

-- ------------------------------------------------------------------------------
-- 3. IDEMPOTENT BACKFILL FOR EXISTING NON-ADMIN auth.users
-- ------------------------------------------------------------------------------
-- 3a. Link existing CRM customers to matching auth.users by email
UPDATE public.customers c
SET auth_user_id = u.id
FROM auth.users u
WHERE c.auth_user_id IS NULL
  AND u.email IS NOT NULL
  AND LOWER(c.email) = LOWER(u.email)
  AND NOT EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM public.customers c2 WHERE c2.auth_user_id = u.id);

-- 3b. Insert any remaining non-admin auth.users missing from public.customers
INSERT INTO public.customers (
  auth_user_id,
  first_name,
  last_name,
  email,
  phone,
  role,
  status,
  subscription_tier,
  admin_first_viewed_at,
  created_at
)
SELECT
  u.id,
  COALESCE(
    NULLIF(BTRIM(u.raw_user_meta_data->>'first_name'), ''),
    NULLIF(SPLIT_PART(BTRIM(COALESCE(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', '')), ' ', 1), ''),
    'New'
  ),
  COALESCE(
    NULLIF(BTRIM(u.raw_user_meta_data->>'last_name'), ''),
    CASE
      WHEN POSITION(' ' IN BTRIM(COALESCE(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', ''))) > 0
      THEN NULLIF(BTRIM(SUBSTRING(BTRIM(COALESCE(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', '')) FROM POSITION(' ' IN BTRIM(COALESCE(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', ''))) + 1)), '')
      ELSE NULL
    END,
    'Client'
  ),
  COALESCE(NULLIF(BTRIM(u.email), ''), u.id::TEXT || '@no-email.local'),
  COALESCE(NULLIF(BTRIM(u.phone), ''), NULLIF(BTRIM(u.raw_user_meta_data->>'phone'), '')),
  'homeowner',
  'lead',
  'none',
  NULL,
  COALESCE(u.created_at, now())
FROM auth.users u
WHERE NOT EXISTS (
    SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = u.id
  )
  AND LOWER(COALESCE(u.raw_user_meta_data->>'role', '')) NOT IN ('admin', 'dispatcher', 'technician')
  AND NOT EXISTS (
    SELECT 1 FROM public.customers c
    WHERE c.auth_user_id = u.id
       OR (u.email IS NOT NULL AND LOWER(c.email) = LOWER(u.email))
  );

-- ------------------------------------------------------------------------------
-- 4. VERIFY / HARDEN RLS FOR CRM & PORTAL TABLES (admin_profiles ONLY)
-- ------------------------------------------------------------------------------
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins can manage CRM customers" ON public.customers;
CREATE POLICY "Admins can manage CRM customers"
  ON public.customers
  FOR ALL
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()));

ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins can manage CRM properties" ON public.properties;
CREATE POLICY "Admins can manage CRM properties"
  ON public.properties
  FOR ALL
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()));

-- Ensure admin_profiles staff can manage property_records & record_attachments
ALTER TABLE public.property_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins full access records" ON public.property_records;
CREATE POLICY "Admins full access records"
  ON public.property_records
  FOR ALL
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()));

ALTER TABLE public.record_attachments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins full access attachments" ON public.record_attachments;
CREATE POLICY "Admins full access attachments"
  ON public.record_attachments
  FOR ALL
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()));

-- Ensure staff can read/upload/delete in private property-records bucket
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'property-records') THEN
    DROP POLICY IF EXISTS "Staff full access property-records storage" ON storage.objects;
    CREATE POLICY "Staff full access property-records storage"
      ON storage.objects
      FOR ALL
      TO authenticated
      USING (
        bucket_id = 'property-records'
        AND EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid())
      )
      WITH CHECK (
        bucket_id = 'property-records'
        AND EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid())
      );
  END IF;
END $$;

-- Grant RPC execute for zone account number generation to authenticated admins
GRANT EXECUTE ON FUNCTION public.generate_zone_account_number(TEXT) TO authenticated;

COMMIT;
