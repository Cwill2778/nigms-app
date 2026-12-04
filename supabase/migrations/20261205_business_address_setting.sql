-- ==============================================================================
-- Migration: 20261205_business_address_setting.sql
-- Description: Add business_address column to public.business_settings with
--              default '1600 Shorter Ave Ste H, Rome, GA 30165' and allow
--              authenticated users to read business_settings for printable docs.
-- ==============================================================================

BEGIN;

ALTER TABLE public.business_settings
  ADD COLUMN IF NOT EXISTS business_address TEXT DEFAULT '1600 Shorter Ave Ste H, Rome, GA 30165';

INSERT INTO public.business_settings (id, business_address)
VALUES ('default', '1600 Shorter Ave Ste H, Rome, GA 30165')
ON CONFLICT (id) DO UPDATE SET
  business_address = COALESCE(
    NULLIF(BTRIM(public.business_settings.business_address), ''),
    '1600 Shorter Ave Ste H, Rome, GA 30165'
  );

-- Preserve staff write policy and allow authenticated portal clients to read settings
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'business_settings'
      AND policyname = 'Authenticated users read business settings'
  ) THEN
    CREATE POLICY "Authenticated users read business settings"
      ON public.business_settings
      FOR SELECT
      TO authenticated
      USING (true);
  END IF;
END $$;

COMMIT;
