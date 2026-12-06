-- ==============================================================================
-- Migration: 20261205_client_claim_links.sql
-- Description:
--   1. Add claim_token, claim_token_created_at, claimed_at to public.customers
--      and backfill URL-safe tokens for existing unclaimed rows.
--   2. Auto-generate claim_token on new unclaimed CRM customers via trigger.
--   3. Update sync_auth_user_to_crm() to link auth_user_id + claimed_at when
--      signing up with claim_token or matching email.
--   4. Add SECURITY DEFINER RPCs: get_claim_preview(p_token) and
--      finalize_client_claim(p_token).
-- ==============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Columns on public.customers
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS claim_token TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS claim_token_created_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;

-- 2. URL-safe random token generator
CREATE OR REPLACE FUNCTION public.generate_claim_token()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_token TEXT;
  v_exists BOOLEAN;
BEGIN
  LOOP
    v_token := replace(replace(replace(encode(gen_random_bytes(24), 'base64'), '+', '-'), '/', '_'), '=', '');
    SELECT EXISTS(SELECT 1 FROM public.customers WHERE claim_token = v_token) INTO v_exists;
    EXIT WHEN NOT v_exists;
  END LOOP;
  RETURN v_token;
END;
$$;

-- 3. Auto-assign claim_token on new unclaimed CRM customers
CREATE OR REPLACE FUNCTION public.assign_customer_claim_token()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.auth_user_id IS NULL AND (NEW.claim_token IS NULL OR BTRIM(NEW.claim_token) = '') THEN
    NEW.claim_token := public.generate_claim_token();
    NEW.claim_token_created_at := COALESCE(NEW.claim_token_created_at, now());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_assign_customer_claim_token ON public.customers;
CREATE TRIGGER trg_assign_customer_claim_token
  BEFORE INSERT ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_customer_claim_token();

-- Backfill existing unclaimed customers
UPDATE public.customers
SET
  claim_token = public.generate_claim_token(),
  claim_token_created_at = COALESCE(claim_token_created_at, now())
WHERE auth_user_id IS NULL
  AND (claim_token IS NULL OR BTRIM(claim_token) = '');

-- 4. Update sync_auth_user_to_crm() to link claim_token or matching email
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
      now()
    );
  END IF;

  RETURN NEW;
END;
$$;

-- 5. Safe public preview RPC (anon + authenticated)
CREATE OR REPLACE FUNCTION public.get_claim_preview(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cust RECORD;
  v_prop_count INTEGER := 0;
  v_rec_count INTEGER := 0;
  v_masked_email TEXT := NULL;
  v_local TEXT;
  v_domain TEXT;
BEGIN
  IF p_token IS NULL OR BTRIM(p_token) = '' THEN
    RETURN jsonb_build_object('valid', false);
  END IF;

  SELECT id, first_name, email, account_number, auth_user_id
  INTO v_cust
  FROM public.customers
  WHERE claim_token = BTRIM(p_token)
    AND auth_user_id IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false);
  END IF;

  IF v_cust.email IS NOT NULL
     AND v_cust.email <> ''
     AND v_cust.email NOT LIKE '%@no-email.local'
     AND v_cust.email NOT LIKE 'pending-%@%'
     AND POSITION('@' IN v_cust.email) > 1 THEN
    v_local := SPLIT_PART(v_cust.email, '@', 1);
    v_domain := SPLIT_PART(v_cust.email, '@', 2);
    v_masked_email := LEFT(v_local, 1) || REPEAT('*', GREATEST(LENGTH(v_local) - 1, 2)) || '@' || v_domain;
  END IF;

  SELECT COUNT(*) INTO v_prop_count
  FROM public.properties
  WHERE owner_id = v_cust.id OR customer_id = v_cust.id;

  IF v_cust.email IS NOT NULL THEN
    SELECT COUNT(*) INTO v_rec_count
    FROM public.property_records pr
    JOIN public.customer_properties cp ON cp.id = pr.property_id
    JOIN public.customer_profiles cpf ON cpf.id = cp.customer_id
    WHERE LOWER(cpf.email) = LOWER(v_cust.email);
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'first_name', v_cust.first_name,
    'account_number', v_cust.account_number,
    'masked_email', v_masked_email,
    'property_count', v_prop_count,
    'record_count', v_rec_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_claim_preview(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_claim_preview(TEXT) TO anon, authenticated;

-- 6. Authenticated claim finalization RPC (single-use)
CREATE OR REPLACE FUNCTION public.finalize_client_claim(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
  v_user_email TEXT;
  v_cust public.customers%ROWTYPE;
  v_prop RECORD;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT email INTO v_user_email FROM auth.users WHERE id = v_uid;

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
    claimed_at = COALESCE(claimed_at, now()),
    claim_token = NULL,
    updated_at = now()
  WHERE id = v_cust.id
  RETURNING * INTO v_cust;

  INSERT INTO public.customer_profiles (id, first_name, last_name, email, phone, account_number, stripe_customer_id, role)
  VALUES (
    v_uid,
    COALESCE(NULLIF(BTRIM(v_cust.first_name), ''), 'New'),
    COALESCE(NULLIF(BTRIM(v_cust.last_name), ''), 'Client'),
    COALESCE(v_user_email, v_cust.email),
    v_cust.phone,
    v_cust.account_number,
    v_cust.stripe_customer_id,
    'client'
  )
  ON CONFLICT (id) DO UPDATE SET
    first_name = CASE WHEN BTRIM(COALESCE(public.customer_profiles.first_name, '')) = '' THEN EXCLUDED.first_name ELSE public.customer_profiles.first_name END,
    last_name = CASE WHEN BTRIM(COALESCE(public.customer_profiles.last_name, '')) = '' THEN EXCLUDED.last_name ELSE public.customer_profiles.last_name END,
    email = COALESCE(EXCLUDED.email, public.customer_profiles.email),
    phone = COALESCE(public.customer_profiles.phone, EXCLUDED.phone),
    account_number = COALESCE(EXCLUDED.account_number, public.customer_profiles.account_number),
    stripe_customer_id = COALESCE(EXCLUDED.stripe_customer_id, public.customer_profiles.stripe_customer_id);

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

REVOKE ALL ON FUNCTION public.finalize_client_claim(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_client_claim(TEXT) TO authenticated;

COMMIT;
