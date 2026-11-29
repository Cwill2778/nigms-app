-- ==============================================================================
-- Migration: 20261129_zone_account_numbers.sql
-- Description: Zone-based randomized 4-digit account numbers (<ZONE>-<XXXX>),
--              backfill existing customers, sync invoices & labor ledger,
--              and auto-upgrade ROME-XXXX when primary property zone is set.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. HELPER: generate_zone_account_number(p_zone TEXT)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.generate_zone_account_number(p_zone TEXT DEFAULT 'ROME')
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prefix TEXT;
  v_suffix TEXT;
  v_candidate TEXT;
  v_exists BOOLEAN;
BEGIN
  v_prefix := UPPER(REGEXP_REPLACE(BTRIM(COALESCE(p_zone, '')), '\s+', ' ', 'g'));
  IF v_prefix = '' THEN
    v_prefix := 'ROME';
  END IF;

  LOOP
    v_suffix := LPAD(FLOOR(RANDOM() * 10000)::INT::TEXT, 4, '0');
    v_candidate := v_prefix || '-' || v_suffix;

    SELECT EXISTS (
      SELECT 1 FROM public.customers WHERE account_number = v_candidate
    ) INTO v_exists;

    EXIT WHEN NOT v_exists;
  END LOOP;

  RETURN v_candidate;
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. BEFORE INSERT TRIGGER ON customers
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assign_customer_account_number()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.account_number IS NULL OR BTRIM(NEW.account_number) = '' THEN
    NEW.account_number := public.generate_zone_account_number('ROME');
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_assign_customer_account_number
  BEFORE INSERT ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_customer_account_number();

-- ------------------------------------------------------------------------------
-- 3. AFTER INSERT/UPDATE TRIGGER ON properties TO UPGRADE ROME-XXXX / LEGACY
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
  v_new_zone TEXT;
  v_suffix TEXT;
  v_new_acct TEXT;
  v_collision BOOLEAN;
BEGIN
  v_cust_id := COALESCE(NEW.owner_id, NEW.customer_id);
  IF v_cust_id IS NULL OR NEW.zone IS NULL OR BTRIM(NEW.zone) = '' THEN
    RETURN NEW;
  END IF;

  SELECT account_number INTO v_current_acct
  FROM public.customers
  WHERE id = v_cust_id
  FOR UPDATE;

  IF v_current_acct IS NULL THEN
    RETURN NEW;
  END IF;

  -- Only auto-upgrade if still on default ROME-XXXX / legacy NIPS-ACCT-XXXXXX, or if marked primary
  IF v_current_acct LIKE 'ROME-%' OR v_current_acct LIKE 'NIPS-ACCT-%' OR COALESCE(NEW.is_primary, false) THEN
    v_new_zone := UPPER(REGEXP_REPLACE(BTRIM(NEW.zone), '\s+', ' ', 'g'));
    IF v_current_acct ~ '-[0-9]{4}$' THEN
      v_suffix := RIGHT(v_current_acct, 4);
      v_new_acct := v_new_zone || '-' || v_suffix;
      SELECT EXISTS (
        SELECT 1 FROM public.customers WHERE account_number = v_new_acct AND id <> v_cust_id
      ) INTO v_collision;
      IF v_collision THEN
        v_new_acct := public.generate_zone_account_number(v_new_zone);
      END IF;
    ELSE
      v_new_acct := public.generate_zone_account_number(v_new_zone);
    END IF;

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
  AFTER INSERT OR UPDATE OF zone, is_primary ON public.properties
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_customer_zone_account_number();

-- ------------------------------------------------------------------------------
-- 4. BACKFILL ALL EXISTING CUSTOMERS & SYNC INVOICES + LABOR LEDGER
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  r RECORD;
  v_zone TEXT;
  v_new_acct TEXT;
BEGIN
  FOR r IN SELECT id, account_number FROM public.customers ORDER BY created_at ASC
  LOOP
    SELECT p.zone INTO v_zone
    FROM public.properties p
    WHERE p.owner_id = r.id OR p.customer_id = r.id
    ORDER BY COALESCE(p.is_primary, false) DESC, p.created_at ASC
    LIMIT 1;

    v_new_acct := public.generate_zone_account_number(COALESCE(NULLIF(BTRIM(v_zone), ''), 'ROME'));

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
