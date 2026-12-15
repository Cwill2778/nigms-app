-- Ensure admin_profiles.employee_id exists and is backfilled,
-- and create public.media_access_logs for audited signed-URL access.

ALTER TABLE public.admin_profiles
  ADD COLUMN IF NOT EXISTS employee_id text;

UPDATE public.admin_profiles
SET employee_id = 'EMP-' || upper(left(id::text, 6))
WHERE employee_id IS NULL OR btrim(employee_id) = '';

CREATE TABLE IF NOT EXISTS public.media_access_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  viewer_user_id uuid,
  viewer_role text,
  bucket_name text NOT NULL,
  file_path text NOT NULL,
  customer_id uuid,
  status text NOT NULL CHECK (status IN ('granted', 'denied')),
  ip_address text,
  user_agent text,
  accessed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_media_access_logs_accessed_at
  ON public.media_access_logs (accessed_at DESC);

CREATE INDEX IF NOT EXISTS idx_media_access_logs_customer_id
  ON public.media_access_logs (customer_id);

ALTER TABLE public.media_access_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can view media access logs" ON public.media_access_logs;
CREATE POLICY "Admins can view media access logs"
  ON public.media_access_logs
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_profiles ap
      WHERE ap.user_id = auth.uid()
        AND COALESCE(ap.is_active, true) = true
        AND lower(COALESCE(ap.role, '')) IN ('admin', 'owner', 'super_admin')
    )
  );
