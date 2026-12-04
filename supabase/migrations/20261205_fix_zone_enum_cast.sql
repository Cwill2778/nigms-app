-- ==============================================================================
-- Migration: 20261205_fix_zone_enum_cast.sql
-- Description: Fix "function public.generate_zone_account_number(rome_service_zone)
--              does not exist" when inserting into public.properties where
--              properties.zone is a rome_service_zone enum.
-- ==============================================================================

BEGIN;

-- 1. Overload generate_zone_account_number for rome_service_zone enum if it exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'rome_service_zone'
  ) THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION public.generate_zone_account_number(p_zone public.rome_service_zone)
      RETURNS TEXT
      LANGUAGE sql
      SECURITY DEFINER
      SET search_path = public
      AS $body$
        SELECT public.generate_zone_account_number(p_zone::TEXT);
      $body$;
    $fn$;
    GRANT EXECUTE ON FUNCTION public.generate_zone_account_number(public.rome_service_zone) TO authenticated;
  END IF;
END $$;

-- 2. Cast NEW.zone::TEXT inside sync_customer_zone_account_number()
CREATE OR REPLACE FUNCTION public.sync_customer_zone_account_number()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cust_id UUID;
  v_current_acct TEXT;
  v_prop_count INTEGER;
  v_new_acct TEXT;
BEGIN
  v_cust_id := COALESCE(NEW.owner_id, NEW.customer_id);
  IF v_cust_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT account_number INTO v_current_acct
  FROM public.customers
  WHERE id = v_cust_id
  FOR UPDATE;

  IF v_current_acct IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO v_prop_count
  FROM public.properties
  WHERE owner_id = v_cust_id OR customer_id = v_cust_id;

  IF v_prop_count = 1 OR v_current_acct LIKE '1000-%' OR NOT (v_current_acct ~ '^[0-9]{4}-[0-9]{4}$') THEN
    v_new_acct := public.generate_zone_account_number(NEW.zone::TEXT);

    IF v_new_acct IS DISTINCT FROM v_current_acct THEN
      UPDATE public.customers SET account_number = v_new_acct WHERE id = v_cust_id;
      UPDATE public.invoices SET account_number = v_new_acct WHERE customer_id = v_cust_id;
      UPDATE public.labor_hour_transactions SET account_number = v_new_acct WHERE customer_id = v_cust_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

COMMIT;
