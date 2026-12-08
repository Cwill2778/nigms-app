-- ==============================================================================
-- Migration: 20261207_admin_role_and_revoke.sql
-- Description:
--   1. Add is_active, revoked_at, and revoked_by columns to public.admin_profiles.
--   2. Create SECURITY DEFINER helpers is_active_staff() and is_active_admin().
--   3. Update get_my_role(), is_admin(), and is_staff() so revoked accounts
--      (is_active = false) immediately lose all staff/admin RLS access across
--      all tables and storage buckets.
--   4. Update public.admin_profiles RLS policies so active admins have full
--      access and workers/technicians can only read their own row.
-- ==============================================================================

BEGIN;

ALTER TABLE public.admin_profiles
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS revoked_by UUID NULL;

CREATE OR REPLACE FUNCTION public.is_active_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_profiles ap
    WHERE ap.user_id = auth.uid()
      AND ap.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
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
SET search_path = public, auth
AS $$
  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM public.admin_profiles ap
      WHERE ap.user_id = auth.uid() AND ap.is_active = false
    ) THEN 'revoked'
    ELSE COALESCE(
      -- 1. Active staff in admin_profiles
      (SELECT LOWER(ap.role::text) FROM public.admin_profiles ap WHERE ap.user_id = auth.uid() AND ap.is_active = true LIMIT 1),
      -- 2. Explicit admin/staff in customer_profiles
      (SELECT role::text FROM public.customer_profiles WHERE id = auth.uid() AND role IN ('admin', 'staff', 'technician', 'worker') LIMIT 1),
      -- 3. Explicit role in raw auth metadata
      (SELECT raw_user_meta_data->>'role' FROM auth.users WHERE id = auth.uid() AND raw_user_meta_data->>'role' IN ('admin', 'staff', 'technician', 'worker') LIMIT 1),
      -- 4. Known business email addresses or domains
      (SELECT 'admin' FROM auth.users WHERE id = auth.uid() AND (
        email ILIKE '%@naileditpropertysolutions.com'
        OR email ILIKE 'charles%'
        OR email ILIKE 'support.nailedit%'
        OR email ILIKE 'cwill2778%'
      ) LIMIT 1),
      -- 5. Standard client profile fallback
      (SELECT COALESCE(role::text, 'client') FROM public.customer_profiles WHERE id = auth.uid() LIMIT 1),
      'anon'
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT public.get_my_role() IN ('admin', 'owner', 'super_admin');
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT public.is_active_staff()
     OR public.get_my_role() IN ('admin', 'owner', 'super_admin', 'staff', 'dispatcher', 'technician', 'worker');
$$;

-- Tighten public.admin_profiles RLS policies
DROP POLICY IF EXISTS "admin_profiles_staff_read" ON public.admin_profiles;
DROP POLICY IF EXISTS "admin_profiles_read_own" ON public.admin_profiles;
CREATE POLICY "admin_profiles_read_own" ON public.admin_profiles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_active_admin() OR public.is_admin());

DROP POLICY IF EXISTS "admin_profiles_admin_all" ON public.admin_profiles;
CREATE POLICY "admin_profiles_admin_all" ON public.admin_profiles
  FOR ALL TO authenticated
  USING (public.is_active_admin() OR public.is_admin())
  WITH CHECK (public.is_active_admin() OR public.is_admin());

COMMIT;
