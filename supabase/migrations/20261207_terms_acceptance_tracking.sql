-- ==============================================================================
-- Migration: 20261207_terms_acceptance_tracking.sql
-- Description:
--   1. Add terms_accepted_at, terms_version, and sms_consent_at to
--      public.customers and public.customer_profiles (IF NOT EXISTS).
--   2. Safely extend sync_auth_user_to_crm() and finalize_client_claim() to
--      record terms_accepted_at, terms_version, and sms_consent_at from
--      auth.users.raw_user_meta_data while preserving all claim-link,
--      NEW-badge, notification backfill, and customer_properties sync logic.
-- ==============================================================================

BEGIN;

-- 1. Add tracking columns to customers and customer_profiles
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS terms_version TEXT NULL,
  ADD COLUMN IF NOT EXISTS sms_consent_at TIMESTAMPTZ NULL;

ALTER TABLE public.customer_profiles
  ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS terms_version TEXT NULL,
  ADD COLUMN IF NOT EXISTS sms_consent_at TIMESTAMPTZ NULL;

-- 2. Extend sync_auth_user_to_crm() preserving all existing logic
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

  IF v_is_staff OR LOWER(COALESCE(NEW.raw_user_meta_data->>'role', '')) IN ('admin', 'dispatcher', 'technician') THEN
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

  -- Also sync acceptance fields onto customer_profiles if row already exists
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

-- 3. Extend finalize_client_claim(p_token) preserving all existing logic
CREATE OR REPLACE FUNCTION public.finalize_client_claim(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
  v_user_email TEXT;
  v_user_meta JSONB;
  v_user_phone TEXT;
  v_terms_accepted_at TIMESTAMPTZ;
  v_terms_version TEXT;
  v_sms_consent_at TIMESTAMPTZ;
  v_cust public.customers%ROWTYPE;
  v_prop RECORD;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT email, raw_user_meta_data
    INTO v_user_email, v_user_meta
  FROM auth.users
  WHERE id = v_uid;

  v_user_phone := NULLIF(BTRIM(COALESCE(v_user_meta->>'phone', '')), '');
  v_terms_version := NULLIF(BTRIM(COALESCE(v_user_meta->>'terms_version', '')), '');
  BEGIN
    v_terms_accepted_at := NULLIF(BTRIM(COALESCE(v_user_meta->>'terms_accepted_at', '')), '')::TIMESTAMPTZ;
  EXCEPTION WHEN OTHERS THEN
    v_terms_accepted_at := NULL;
  END;
  BEGIN
    v_sms_consent_at := NULLIF(BTRIM(COALESCE(v_user_meta->>'sms_consent_at', '')), '')::TIMESTAMPTZ;
  EXCEPTION WHEN OTHERS THEN
    v_sms_consent_at := NULL;
  END;

  IF p_token IS NOT NULL AND BTRIM(p_token) <> '' THEN
    SELECT * INTO v_cust
    FROM public.customers
    WHERE claim_token = BTRIM(p_token)
      AND (auth_user_id IS NULL OR auth_user_id = v_uid)
    LIMIT 1;
  END IF;

  IF v_cust.id IS NULL THEN
    SELECT * INTO v_cust
    FROM public.customers
    WHERE auth_user_id = v_uid
    LIMIT 1;
  END IF;

  IF v_cust.id IS NULL THEN
    RETURN jsonb_build_object('claimed', false, 'reason', 'invalid_or_already_claimed');
  END IF;

  UPDATE public.customers
  SET
    auth_user_id = v_uid,
    email = CASE
      WHEN (email IS NULL OR BTRIM(email) = '' OR email LIKE '%@no-email.local' OR email LIKE 'pending-%@%')
           AND v_user_email IS NOT NULL
      THEN v_user_email
      ELSE email
    END,
    phone = COALESCE(NULLIF(BTRIM(phone), ''), v_user_phone),
    terms_accepted_at = COALESCE(terms_accepted_at, v_terms_accepted_at),
    terms_version = COALESCE(terms_version, v_terms_version),
    sms_consent_at = COALESCE(sms_consent_at, v_sms_consent_at),
    claimed_at = COALESCE(claimed_at, now()),
    claim_token = NULL,
    updated_at = now()
  WHERE id = v_cust.id
  RETURNING * INTO v_cust;

  UPDATE public.client_notifications
  SET auth_user_id = v_uid
  WHERE customer_id = v_cust.id
    AND auth_user_id IS NULL;

  INSERT INTO public.customer_profiles (
    id, first_name, last_name, email, phone, account_number, stripe_customer_id,
    role, terms_accepted_at, terms_version, sms_consent_at
  )
  VALUES (
    v_uid,
    COALESCE(NULLIF(BTRIM(v_cust.first_name), ''), 'New'),
    COALESCE(NULLIF(BTRIM(v_cust.last_name), ''), 'Client'),
    COALESCE(v_user_email, v_cust.email),
    v_cust.phone,
    v_cust.account_number,
    v_cust.stripe_customer_id,
    'client',
    v_cust.terms_accepted_at,
    v_cust.terms_version,
    v_cust.sms_consent_at
  )
  ON CONFLICT (id) DO UPDATE SET
    first_name = CASE WHEN BTRIM(COALESCE(public.customer_profiles.first_name, '')) = '' THEN EXCLUDED.first_name ELSE public.customer_profiles.first_name END,
    last_name = CASE WHEN BTRIM(COALESCE(public.customer_profiles.last_name, '')) = '' THEN EXCLUDED.last_name ELSE public.customer_profiles.last_name END,
    email = COALESCE(EXCLUDED.email, public.customer_profiles.email),
    phone = COALESCE(public.customer_profiles.phone, EXCLUDED.phone),
    account_number = COALESCE(EXCLUDED.account_number, public.customer_profiles.account_number),
    stripe_customer_id = COALESCE(EXCLUDED.stripe_customer_id, public.customer_profiles.stripe_customer_id),
    terms_accepted_at = COALESCE(public.customer_profiles.terms_accepted_at, EXCLUDED.terms_accepted_at),
    terms_version = COALESCE(public.customer_profiles.terms_version, EXCLUDED.terms_version),
    sms_consent_at = COALESCE(public.customer_profiles.sms_consent_at, EXCLUDED.sms_consent_at);

  FOR v_prop IN
    SELECT * FROM public.properties
    WHERE owner_id = v_cust.id OR customer_id = v_cust.id
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.customer_properties cp
      WHERE cp.customer_id = v_uid
        AND LOWER(BTRIM(cp.address_line1)) = LOWER(BTRIM(v_prop.address_line_1))
    ) THEN
      INSERT INTO public.customer_properties (
        customer_id,
        label,
        address_line1,
        address_line2,
        city,
        state,
        zip,
        area,
        notes
      ) VALUES (
        v_uid,
        COALESCE(NULLIF(BTRIM(v_prop.zone::TEXT), '') || ' Property', 'Primary'),
        v_prop.address_line_1,
        v_prop.address_line_2,
        COALESCE(NULLIF(BTRIM(v_prop.city), ''), 'Rome'),
        COALESCE(NULLIF(BTRIM(v_prop.state), ''), 'GA'),
        COALESCE(NULLIF(BTRIM(v_prop.zip_code), ''), '30161'),
        v_prop.zone::TEXT,
        v_prop.notes
      );
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'claimed', true,
    'customer_id', v_cust.id,
    'account_number', v_cust.account_number
  );
END;
$$;

COMMIT;
