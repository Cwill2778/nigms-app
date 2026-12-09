-- ==============================================================================
-- Migration: 20261208_fix_notifications_persistence.sql
-- Description:
--   1. Ensure authenticated clients can SELECT and UPDATE (mark read) their
--      own public.client_notifications rows via auth_user_id, customer_id,
--      or email-matched customer record.
--   2. Add read_at column to public.admin_activity_feed and ensure active staff
--      have SELECT, INSERT, and UPDATE RLS policies on admin_activity_feed.
-- ==============================================================================

BEGIN;

-- 1. Client Notifications RLS (SELECT + UPDATE)
DROP POLICY IF EXISTS "Clients read own notifications" ON public.client_notifications;
CREATE POLICY "Clients read own notifications"
  ON public.client_notifications
  FOR SELECT
  TO authenticated
  USING (
    auth_user_id = auth.uid()
    OR customer_id IN (
      SELECT c.id
      FROM public.customers c
      WHERE c.auth_user_id = auth.uid()
         OR (c.email IS NOT NULL AND LOWER(c.email) = LOWER(COALESCE(auth.jwt()->>'email', '')))
    )
  );

DROP POLICY IF EXISTS "Clients mark own notifications read" ON public.client_notifications;
CREATE POLICY "Clients mark own notifications read"
  ON public.client_notifications
  FOR UPDATE
  TO authenticated
  USING (
    auth_user_id = auth.uid()
    OR customer_id IN (
      SELECT c.id
      FROM public.customers c
      WHERE c.auth_user_id = auth.uid()
         OR (c.email IS NOT NULL AND LOWER(c.email) = LOWER(COALESCE(auth.jwt()->>'email', '')))
    )
  )
  WITH CHECK (
    auth_user_id = auth.uid()
    OR customer_id IN (
      SELECT c.id
      FROM public.customers c
      WHERE c.auth_user_id = auth.uid()
         OR (c.email IS NOT NULL AND LOWER(c.email) = LOWER(COALESCE(auth.jwt()->>'email', '')))
    )
  );

-- 2. Admin Activity Feed read_at + Staff SELECT/INSERT/UPDATE RLS
ALTER TABLE public.admin_activity_feed
  ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_admin_activity_feed_unread
  ON public.admin_activity_feed (read_at, created_at DESC);

DROP POLICY IF EXISTS "Staff read admin_activity_feed" ON public.admin_activity_feed;
CREATE POLICY "Staff read admin_activity_feed"
  ON public.admin_activity_feed
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.admin_profiles ap
      WHERE ap.user_id = auth.uid() AND ap.is_active = true
    )
  );

DROP POLICY IF EXISTS "Staff insert admin_activity_feed" ON public.admin_activity_feed;
CREATE POLICY "Staff insert admin_activity_feed"
  ON public.admin_activity_feed
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.admin_profiles ap
      WHERE ap.user_id = auth.uid() AND ap.is_active = true
    )
  );

DROP POLICY IF EXISTS "Staff update admin_activity_feed" ON public.admin_activity_feed;
CREATE POLICY "Staff update admin_activity_feed"
  ON public.admin_activity_feed
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.admin_profiles ap
      WHERE ap.user_id = auth.uid() AND ap.is_active = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.admin_profiles ap
      WHERE ap.user_id = auth.uid() AND ap.is_active = true
    )
  );

COMMIT;
