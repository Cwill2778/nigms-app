-- ==============================================================================
-- Migration: 20261207_multi_unit_properties.sql
-- Description:
--   1. Add backwards-compatible multi-unit columns to public.properties and
--      public.customer_properties: property_type, unit_label, building_name.
--   2. Preserve all existing RLS policies untouched.
--   3. Extend finalize_client_claim(p_token) so synced customer_properties
--      carry over property_type, unit_label, and building_name and match on
--      (address_line1, unit_label) so multi-unit buildings sync every unit.
-- ==============================================================================

BEGIN;

ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS property_type TEXT NOT NULL DEFAULT 'single_family',
  ADD COLUMN IF NOT EXISTS unit_label TEXT NULL,
  ADD COLUMN IF NOT EXISTS building_name TEXT NULL;

ALTER TABLE public.customer_properties
  ADD COLUMN IF NOT EXISTS property_type TEXT NOT NULL DEFAULT 'single_family',
  ADD COLUMN IF NOT EXISTS unit_label TEXT NULL,
  ADD COLUMN IF NOT EXISTS building_name TEXT NULL;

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
        AND LOWER(BTRIM(COALESCE(cp.unit_label, ''))) = LOWER(BTRIM(COALESCE(v_prop.unit_label, '')))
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
        notes,
        property_type,
        unit_label,
        building_name
      ) VALUES (
        v_uid,
        COALESCE(
          NULLIF(BTRIM(
            CASE
              WHEN NULLIF(BTRIM(v_prop.building_name), '') IS NOT NULL AND NULLIF(BTRIM(v_prop.unit_label), '') IS NOT NULL
                THEN BTRIM(v_prop.building_name) || ' • ' || BTRIM(v_prop.unit_label)
              WHEN NULLIF(BTRIM(v_prop.unit_label), '') IS NOT NULL
                THEN COALESCE(NULLIF(BTRIM(v_prop.zone::TEXT), '') || ' ', '') || BTRIM(v_prop.unit_label)
              ELSE NULLIF(BTRIM(v_prop.zone::TEXT), '') || ' Property'
            END
          ), ''),
          'Primary'
        ),
        v_prop.address_line_1,
        v_prop.address_line_2,
        COALESCE(NULLIF(BTRIM(v_prop.city), ''), 'Rome'),
        COALESCE(NULLIF(BTRIM(v_prop.state), ''), 'GA'),
        COALESCE(NULLIF(BTRIM(v_prop.zip_code), ''), '30161'),
        v_prop.zone::TEXT,
        v_prop.notes,
        COALESCE(NULLIF(BTRIM(v_prop.property_type), ''), 'single_family'),
        NULLIF(BTRIM(v_prop.unit_label), ''),
        NULLIF(BTRIM(v_prop.building_name), '')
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
