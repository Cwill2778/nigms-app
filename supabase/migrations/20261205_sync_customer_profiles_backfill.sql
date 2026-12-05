-- ==============================================================================
-- Migration: 20261205_sync_customer_profiles_backfill.sql
-- Description: Ensure every non-admin auth.users account has a customer_profiles
--              row (preventing customer_properties_customer_id_fkey errors) and
--              ensure admin_profiles staff have full access to customer_profiles
--              and customer_properties.
-- ==============================================================================

BEGIN;

INSERT INTO public.customer_profiles (id, first_name, last_name, email, account_number, role)
SELECT
  u.id,
  COALESCE(NULLIF(BTRIM(u.raw_user_meta_data->>'first_name'), ''), 'New'),
  COALESCE(NULLIF(BTRIM(u.raw_user_meta_data->>'last_name'), ''), 'Client'),
  COALESCE(u.email, u.id::TEXT || '@no-email.local'),
  COALESCE(
    (SELECT c.account_number FROM public.customers c WHERE c.auth_user_id = u.id LIMIT 1),
    public.generate_zone_account_number(NULL)
  ),
  'client'
FROM auth.users u
LEFT JOIN public.customer_profiles cp ON cp.id = u.id
WHERE cp.id IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = u.id)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.customer_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff manage customer_profiles" ON public.customer_profiles;
CREATE POLICY "Staff manage customer_profiles"
  ON public.customer_profiles
  FOR ALL
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()));

ALTER TABLE public.customer_properties ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff manage customer_properties" ON public.customer_properties;
CREATE POLICY "Staff manage customer_properties"
  ON public.customer_properties
  FOR ALL
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()));

COMMIT;
