-- ==============================================================================
-- Migration: 20261206_fix_zone_account_prefix.sql
-- Description:
--   1. Replace legacy '100644-XXXX' generator in public.generate_account_number()
--      with public.generate_zone_account_number(NULL) so new accounts never
--      receive the legacy 6-digit '100644-' prefix.
--   2. Update public.sync_customer_zone_account_number() so syncing a zone
--      account number on public.customers also updates linked
--      public.customer_profiles.account_number.
--   3. Safely backfill any remaining '100644-%' / non-ZONE_ID-RANDOM4 rows in
--      public.customers and public.customer_profiles using their primary
--      property's zone (e.g., West Rome -> 1020-XXXX).
-- ==============================================================================

BEGIN;

-- 1. Replace legacy 100644-XXXX generator
CREATE OR REPLACE FUNCTION public.generate_account_number()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.generate_zone_account_number(NULL);
$$;

-- 2. Sync customer_profiles.account_number whenever customers.account_number updates from property zone
CREATE OR REPLACE FUNCTION public.sync_customer_zone_account_number()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cust_id UUID;
  v_auth_user_id UUID;
  v_current_acct TEXT;
  v_prop_count INTEGER;
  v_new_acct TEXT;
BEGIN
  v_cust_id := COALESCE(NEW.owner_id, NEW.customer_id);
  IF v_cust_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT account_number, auth_user_id
    INTO v_current_acct, v_auth_user_id
  FROM public.customers
  WHERE id = v_cust_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO v_prop_count
  FROM public.properties
  WHERE owner_id = v_cust_id OR customer_id = v_cust_id;

  IF v_prop_count = 1
     OR v_current_acct IS NULL
     OR v_current_acct LIKE '1000-%'
     OR v_current_acct LIKE '100644-%'
     OR NOT (v_current_acct ~ '^[0-9]{4}-[0-9]{4}$') THEN
    v_new_acct := public.generate_zone_account_number(NEW.zone::TEXT);

    IF v_new_acct IS DISTINCT FROM v_current_acct THEN
      UPDATE public.customers SET account_number = v_new_acct WHERE id = v_cust_id;
      UPDATE public.invoices SET account_number = v_new_acct WHERE customer_id = v_cust_id;
      UPDATE public.labor_hour_transactions SET account_number = v_new_acct WHERE customer_id = v_cust_id;
      IF v_auth_user_id IS NOT NULL THEN
        UPDATE public.customer_profiles SET account_number = v_new_acct WHERE id = v_auth_user_id;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 3. Backfill legacy 100644-% or non-4-digit-prefix accounts safely
DO $$
DECLARE
  r RECORD;
  v_zone TEXT;
  v_new_acct TEXT;
BEGIN
  FOR r IN
    SELECT c.id, c.auth_user_id, c.account_number
    FROM public.customers c
    WHERE c.account_number IS NULL
       OR c.account_number LIKE '100644-%'
       OR NOT (c.account_number ~ '^[0-9]{4}-[0-9]{4}$')
  LOOP
    SELECT p.zone::TEXT INTO v_zone
    FROM public.properties p
    WHERE p.owner_id = r.id OR p.customer_id = r.id
    ORDER BY COALESCE(p.is_primary, false) DESC, p.created_at ASC
    LIMIT 1;

    v_new_acct := public.generate_zone_account_number(v_zone);

    UPDATE public.customers SET account_number = v_new_acct WHERE id = r.id;
    UPDATE public.invoices SET account_number = v_new_acct WHERE customer_id = r.id;
    UPDATE public.labor_hour_transactions SET account_number = v_new_acct WHERE customer_id = r.id;
    IF r.auth_user_id IS NOT NULL THEN
      UPDATE public.customer_profiles SET account_number = v_new_acct WHERE id = r.auth_user_id;
    END IF;
  END LOOP;

  -- Also sync any customer_profiles still carrying 100644-% from their linked customer or property
  UPDATE public.customer_profiles cp
  SET account_number = COALESCE(
    (SELECT c.account_number FROM public.customers c WHERE c.auth_user_id = cp.id AND c.account_number ~ '^[0-9]{4}-[0-9]{4}$' LIMIT 1),
    (SELECT public.generate_zone_account_number(NULL))
  )
  WHERE cp.account_number IS NULL
     OR cp.account_number LIKE '100644-%'
     OR NOT (cp.account_number ~ '^[0-9]{4}-[0-9]{4}$');
END $$;

COMMIT;
