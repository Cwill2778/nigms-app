-- ==============================================================================
-- Migration: 20261210_onboarding_and_staff_password.sql
-- Description:
--   1. Add onboarding_completed_at and password_set_at to public.admin_profiles.
--   2. Add onboarding_completed_at to public.customers and public.customer_profiles.
--   3. Add SECURITY DEFINER RPCs (SET search_path = public) so authenticated
--      clients and staff can safely stamp their own onboarding / password setup
--      timestamps without weakening RLS on role or is_active.
-- ==============================================================================

BEGIN;

ALTER TABLE public.admin_profiles
  ADD COLUMN IF NOT EXISTS onboarding_completed_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS password_set_at TIMESTAMPTZ NULL;

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS onboarding_completed_at TIMESTAMPTZ NULL;

ALTER TABLE public.customer_profiles
  ADD COLUMN IF NOT EXISTS onboarding_completed_at TIMESTAMPTZ NULL;

-- Client onboarding completion RPC
CREATE OR REPLACE FUNCTION public.complete_client_onboarding()
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  UPDATE public.customer_profiles
  SET onboarding_completed_at = COALESCE(onboarding_completed_at, v_now),
      updated_at = v_now
  WHERE id = auth.uid();

  UPDATE public.customers
  SET onboarding_completed_at = COALESCE(onboarding_completed_at, v_now),
      updated_at = v_now
  WHERE auth_user_id = auth.uid()
     OR (email IS NOT NULL AND LOWER(email) = LOWER(COALESCE(auth.jwt()->>'email', '')));

  RETURN v_now;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_client_onboarding() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_client_onboarding() TO authenticated;

-- Staff password setup completion RPC
CREATE OR REPLACE FUNCTION public.complete_staff_password_setup()
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  UPDATE public.admin_profiles
  SET password_set_at = COALESCE(password_set_at, v_now),
      invite_status = 'active',
      updated_at = v_now
  WHERE user_id = auth.uid();

  RETURN v_now;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_staff_password_setup() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_staff_password_setup() TO authenticated;

-- Staff onboarding completion RPC
CREATE OR REPLACE FUNCTION public.complete_staff_onboarding()
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  UPDATE public.admin_profiles
  SET onboarding_completed_at = COALESCE(onboarding_completed_at, v_now),
      updated_at = v_now
  WHERE user_id = auth.uid();

  RETURN v_now;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_staff_onboarding() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_staff_onboarding() TO authenticated;

COMMIT;
