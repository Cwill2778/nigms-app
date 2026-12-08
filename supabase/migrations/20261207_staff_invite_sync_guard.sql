-- ==============================================================================
-- Migration: 20261207_staff_invite_sync_guard.sql
-- Description:
--   1. Add optional phone column to public.admin_profiles (IF NOT EXISTS).
--   2. Update sync_auth_user_to_crm() to skip inserting into public.customers
--      whenever raw_user_meta_data->>'is_staff' = 'true' or role is
--      admin/dispatcher/technician/worker, while preserving all existing
--      claim-link, NEW-badge, terms/SMS acceptance, and customer_properties logic.
-- ==============================================================================

BEGIN;

ALTER TABLE public.admin_profiles
  ADD COLUMN IF NOT EXISTS phone TEXT NULL;

CREATE OR REPLACE FUNCTION public.sync_auth_user_to_crm()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_staff BOOLEAN;
  v_email TEXT;
  v_claim_token TEXT;
  v_full_name TEXT;
  v_first_name TEXT;
  v_last_name TEXT;
  v_phone TEXT;
  v_terms_accepted_at TIMESTAMPTZ;
  v_terms_version TEXT;
  v_sms_consent_at TIMESTAMPTZ;
  v_existing_id UUID;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = NEW.id
  ) INTO v_is_staff;

  IF v_is_staff
     OR LOWER(COALESCE(NEW.raw_user_meta_data->>'is_staff', '')) = 'true'
     OR LOWER(COALESCE(NEW.raw_user_meta_data->>'role', '')) IN ('admin', 'dispatcher', 'technician', 'worker')
  THEN
    RETURN NEW;
  END IF;

  v_email := COALESCE(NULLIF(BTRIM(NEW.email), ''), NEW.id::TEXT || '@no-email.local');
  v_claim_token := NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'claim_token', '')), '');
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

  v_terms_version := NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'terms_version', '')), '');
  BEGIN
    v_terms_accepted_at := NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'terms_accepted_at', '')), '')::TIMESTAMPTZ;
  EXCEPTION WHEN OTHERS THEN
    v_terms_accepted_at := NULL;
  END;
  BEGIN
    v_sms_consent_at := NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'sms_consent_at', '')), '')::TIMESTAMPTZ;
  EXCEPTION WHEN OTHERS THEN
    v_sms_consent_at := NULL;
  END;

  IF v_claim_token IS NOT NULL THEN
    SELECT id INTO v_existing_id
    FROM public.customers
    WHERE claim_token = v_claim_token
      AND auth_user_id IS NULL
    LIMIT 1;
  END IF;

  IF v_existing_id IS NULL THEN
    SELECT id INTO v_existing_id
    FROM public.customers
    WHERE auth_user_id = NEW.id OR LOWER(email) = LOWER(v_email)
    ORDER BY (auth_user_id = NEW.id) DESC, created_at ASC
    LIMIT 1;
  END IF;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.customers
    SET
      auth_user_id = COALESCE(auth_user_id, NEW.id),
      email = CASE WHEN email LIKE '%@no-email.local' OR email LIKE 'pending-%@%' OR BTRIM(COALESCE(email, '')) = '' THEN v_email ELSE email END,
      first_name = CASE WHEN BTRIM(COALESCE(first_name, '')) IN ('', 'New') THEN v_first_name ELSE first_name END,
      last_name = CASE WHEN BTRIM(COALESCE(last_name, '')) IN ('', 'Client') THEN v_last_name ELSE last_name END,
      phone = COALESCE(NULLIF(BTRIM(phone), ''), v_phone),
      terms_accepted_at = COALESCE(terms_accepted_at, v_terms_accepted_at),
      terms_version = COALESCE(terms_version, v_terms_version),
      sms_consent_at = COALESCE(sms_consent_at, v_sms_consent_at),
      claimed_at = COALESCE(claimed_at, now()),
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
      admin_first_viewed_at,
      terms_accepted_at,
      terms_version,
      sms_consent_at,
      claimed_at
    ) VALUES (
      NEW.id,
      v_first_name,
      v_last_name,
      v_email,
      v_phone,
      'homeowner',
      'lead',
      'none',
      NULL,
      v_terms_accepted_at,
      v_terms_version,
      v_sms_consent_at,
      now()
    );
  END IF;

  UPDATE public.customer_profiles
  SET
    phone = COALESCE(NULLIF(BTRIM(phone), ''), v_phone),
    terms_accepted_at = COALESCE(terms_accepted_at, v_terms_accepted_at),
    terms_version = COALESCE(terms_version, v_terms_version),
    sms_consent_at = COALESCE(sms_consent_at, v_sms_consent_at)
  WHERE id = NEW.id;

  RETURN NEW;
END;
$$;

COMMIT;
