-- ==============================================================================
-- Migration: 20261129_service_zone_ids.sql
-- Description: Numeric 4-digit service_zones lookup table, XXXX-YYYY account
--              number generator, first-property assignment trigger, and backfill.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. CREATE service_zones LOOKUP TABLE + RLS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_zones (
  zone_id TEXT PRIMARY KEY,
  zone_name TEXT UNIQUE NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

ALTER TABLE public.service_zones ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'service_zones' AND policyname = 'Public read service zones'
  ) THEN
    CREATE POLICY "Public read service zones"
      ON public.service_zones
      FOR SELECT
      TO anon, authenticated
      USING (true);
  END IF;
END $$;

INSERT INTO public.service_zones (zone_id, zone_name, sort_order) VALUES
  ('1010', 'Downtown Rome', 1),
  ('1020', 'West Rome', 2),
  ('1030', 'North Rome', 3),
  ('1040', 'East Rome', 4),
  ('1050', 'South Rome', 5),
  ('2010', 'Armuchee', 6),
  ('2020', 'Lindale', 7),
  ('2030', 'Coosa', 8),
  ('2040', 'Cave Spring', 9),
  ('2050', 'Shannon', 10),
  ('1000', 'Unassigned / Other', 99)
ON CONFLICT (zone_id) DO UPDATE SET
  zone_name = EXCLUDED.zone_name,
  sort_order = EXCLUDED.sort_order;

-- ------------------------------------------------------------------------------
-- 2. ACCOUNT NUMBER GENERATOR: generate_zone_account_number(p_zone TEXT)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.generate_zone_account_number(p_zone TEXT DEFAULT NULL)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_zone_id TEXT;
  v_suffix TEXT;
  v_candidate TEXT;
  v_exists BOOLEAN;
BEGIN
  IF p_zone IS NOT NULL AND BTRIM(p_zone) <> '' THEN
    SELECT zone_id INTO v_zone_id
    FROM public.service_zones
    WHERE LOWER(zone_name) = LOWER(BTRIM(p_zone))
    LIMIT 1;
  END IF;

  v_zone_id := COALESCE(v_zone_id, '1000');

  LOOP
    v_suffix := LPAD(FLOOR(RANDOM() * 10000)::INT::TEXT, 4, '0');
    v_candidate := v_zone_id || '-' || v_suffix;

    SELECT EXISTS (
      SELECT 1 FROM public.customers WHERE account_number = v_candidate
    ) INTO v_exists;

    EXIT WHEN NOT v_exists;
  END LOOP;

  RETURN v_candidate;
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. BEFORE INSERT TRIGGER ON customers (temporary 1000-YYYY)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assign_customer_account_number()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.account_number IS NULL OR BTRIM(NEW.account_number) = '' THEN
    NEW.account_number := public.generate_zone_account_number(NULL);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_assign_customer_account_number
  BEFORE INSERT ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_customer_account_number();

-- ------------------------------------------------------------------------------
-- 4. AFTER INSERT TRIGGER ON properties (FIRST PROPERTY PERMANENT ASSIGNMENT)
-- ------------------------------------------------------------------------------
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

  -- Only assign on the first property OR if still holding a temporary 1000-XXXX / non-numeric code
  IF v_prop_count = 1 OR v_current_acct LIKE '1000-%' OR NOT (v_current_acct ~ '^[0-9]{4}-[0-9]{4}$') THEN
    v_new_acct := public.generate_zone_account_number(NEW.zone);

    IF v_new_acct IS DISTINCT FROM v_current_acct THEN
      UPDATE public.customers SET account_number = v_new_acct WHERE id = v_cust_id;
      UPDATE public.invoices SET account_number = v_new_acct WHERE customer_id = v_cust_id;
      UPDATE public.labor_hour_transactions SET account_number = v_new_acct WHERE customer_id = v_cust_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_sync_customer_zone_account_number
  AFTER INSERT ON public.properties
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_customer_zone_account_number();

-- ------------------------------------------------------------------------------
-- 5. ONE-TIME BACKFILL FOR EXISTING CUSTOMERS + SYNC INVOICES & LEDGER
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  r RECORD;
  v_zone TEXT;
  v_new_acct TEXT;
BEGIN
  FOR r IN SELECT id FROM public.customers ORDER BY created_at ASC
  LOOP
    SELECT p.zone INTO v_zone
    FROM public.properties p
    WHERE p.owner_id = r.id OR p.customer_id = r.id
    ORDER BY COALESCE(p.is_primary, false) DESC, p.created_at ASC
    LIMIT 1;

    v_new_acct := public.generate_zone_account_number(v_zone);

    UPDATE public.customers
    SET account_number = v_new_acct
    WHERE id = r.id;

    UPDATE public.invoices
    SET account_number = v_new_acct
    WHERE customer_id = r.id;

    UPDATE public.labor_hour_transactions
    SET account_number = v_new_acct
    WHERE customer_id = r.id;
  END LOOP;
END $$;

COMMIT;
