-- ==============================================================================
-- Migration: 20261208_team_invite_status.sql
-- Description:
--   1. Add invite_status ('pending' | 'active') and invited_at to public.admin_profiles.
--   2. Add SECURITY DEFINER RPC complete_staff_invite() so a newly invited team
--      member can mark their own invite_status = 'active' right after setting
--      their password on /set-password without opening admin_profiles RLS.
-- ==============================================================================

BEGIN;

ALTER TABLE public.admin_profiles
  ADD COLUMN IF NOT EXISTS invite_status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS invited_at TIMESTAMPTZ NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'admin_profiles_invite_status_check'
  ) THEN
    ALTER TABLE public.admin_profiles
      ADD CONSTRAINT admin_profiles_invite_status_check
      CHECK (invite_status IN ('pending', 'active'));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.complete_staff_invite()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.admin_profiles
  SET invite_status = 'active',
      updated_at = NOW()
  WHERE user_id = auth.uid()
    AND invite_status = 'pending';
END;
$$;

REVOKE ALL ON FUNCTION public.complete_staff_invite() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_staff_invite() TO authenticated;

COMMIT;
