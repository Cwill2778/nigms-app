-- ==============================================================================
-- Migration: 20261129_crm_invoices_ledger.sql
-- Description: Client account numbers, mailing addresses, one-time invoices &
--              materials line items, immutable labor_hour_transactions ledger,
--              and strict admin-only admin_credit_labor_hours RPC.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. CUSTOMERS: ACCOUNT NUMBER + MAILING ADDRESS
-- ------------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.customer_account_seq START 100001;

ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS account_number TEXT;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS mailing_address TEXT;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS mailing_city TEXT DEFAULT 'Rome';
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS mailing_state TEXT DEFAULT 'GA';
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS mailing_zip TEXT;

CREATE OR REPLACE FUNCTION public.assign_customer_account_number()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.account_number IS NULL OR BTRIM(NEW.account_number) = '' THEN
    NEW.account_number := 'NIPS-ACCT-' || LPAD(nextval('public.customer_account_seq')::TEXT, 6, '0');
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_assign_customer_account_number
  BEFORE INSERT ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_customer_account_number();

-- Backfill any existing customers missing an account_number
UPDATE public.customers
SET account_number = 'NIPS-ACCT-' || LPAD(nextval('public.customer_account_seq')::TEXT, 6, '0')
WHERE account_number IS NULL OR BTRIM(account_number) = '';

ALTER TABLE public.customers ALTER COLUMN account_number SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'customers_account_number_unique'
  ) THEN
    ALTER TABLE public.customers ADD CONSTRAINT customers_account_number_unique UNIQUE (account_number);
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 2. PROPERTIES: ENSURE ACCESS & MAILING SUPPORT COLUMNS
-- ------------------------------------------------------------------------------
ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES public.customers(id) ON DELETE CASCADE;
ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS unit TEXT;
ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS access_notes TEXT;
ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS is_primary BOOLEAN DEFAULT false;

-- ------------------------------------------------------------------------------
-- 3. INVOICES & INVOICE_LINE_ITEMS + RLS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL UNIQUE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  account_number TEXT NOT NULL,
  property_id UUID REFERENCES public.properties(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'paid', 'void')),
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE,
  subtotal NUMERIC(10, 2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  credit_applied NUMERIC(10, 2) NOT NULL DEFAULT 0,
  total_due NUMERIC(10, 2) NOT NULL DEFAULT 0,
  notes TEXT,
  stripe_invoice_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_invoices_customer_id ON public.invoices (customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.invoice_line_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('materials', 'labor', 'diagnostic', 'other')),
  description TEXT NOT NULL,
  quantity NUMERIC(10, 2) NOT NULL DEFAULT 1,
  unit_price NUMERIC(10, 2) NOT NULL DEFAULT 0,
  line_total NUMERIC(10, 2) NOT NULL DEFAULT 0
);

ALTER TABLE public.invoice_line_items ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_invoice_line_items_invoice_id ON public.invoice_line_items (invoice_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'invoices' AND policyname = 'Admins manage invoices'
  ) THEN
    CREATE POLICY "Admins manage invoices"
      ON public.invoices
      FOR ALL
      TO authenticated
      USING (
        EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid())
      )
      WITH CHECK (
        EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid())
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'invoice_line_items' AND policyname = 'Admins manage invoice line items'
  ) THEN
    CREATE POLICY "Admins manage invoice line items"
      ON public.invoice_line_items
      FOR ALL
      TO authenticated
      USING (
        EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid())
      )
      WITH CHECK (
        EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid())
      );
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 4. IMMUTABLE LABOR HOUR TRANSACTIONS LEDGER + STRICT ADMIN-ONLY RPC
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.labor_hour_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  account_number TEXT NOT NULL,
  transaction_type TEXT NOT NULL CHECK (
    transaction_type IN (
      'pack_purchase',
      'plan_allotment',
      'work_order_usage',
      'admin_credit',
      'admin_adjustment'
    )
  ),
  hours_delta NUMERIC(8, 2) NOT NULL,
  cost_amount NUMERIC(10, 2),
  running_balance NUMERIC(8, 2) NOT NULL,
  work_order_id UUID REFERENCES public.work_orders(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.labor_hour_transactions ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_labor_tx_customer_created
  ON public.labor_hour_transactions (customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_labor_tx_account_number
  ON public.labor_hour_transactions (account_number);

-- Strict RLS: Admins can SELECT; Service Role can INSERT; NO UPDATE or DELETE policies (immutable)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'labor_hour_transactions' AND policyname = 'Admins can read labor transactions'
  ) THEN
    CREATE POLICY "Admins can read labor transactions"
      ON public.labor_hour_transactions
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid())
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'labor_hour_transactions' AND policyname = 'Service role inserts labor transactions'
  ) THEN
    CREATE POLICY "Service role inserts labor transactions"
      ON public.labor_hour_transactions
      FOR INSERT
      TO service_role
      WITH CHECK (true);
  END IF;
END $$;

-- Strict Admin-Only SECURITY DEFINER RPC for crediting/adjusting labor hours
CREATE OR REPLACE FUNCTION public.admin_credit_labor_hours(
  p_customer_id UUID,
  p_hours NUMERIC,
  p_reason TEXT,
  p_cost NUMERIC DEFAULT 0
)
RETURNS public.labor_hour_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID;
  v_is_admin BOOLEAN;
  v_account_number TEXT;
  v_prev_balance NUMERIC(8, 2) := 0;
  v_new_balance NUMERIC(8, 2);
  v_row public.labor_hour_transactions;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.admin_profiles ap
    WHERE ap.user_id = v_caller_id
      AND LOWER(COALESCE(ap.role, '')) = 'admin'
  ) INTO v_is_admin;

  IF NOT v_is_admin THEN
    RAISE EXCEPTION 'Forbidden: only active Admin users may credit labor hours';
  END IF;

  IF p_hours IS NULL OR p_hours <= 0 THEN
    RAISE EXCEPTION 'Hours to credit must be greater than zero';
  END IF;

  IF p_reason IS NULL OR BTRIM(p_reason) = '' THEN
    RAISE EXCEPTION 'Audit reason is required';
  END IF;

  -- Lock customer row to serialize concurrent ledger updates
  SELECT account_number INTO v_account_number
  FROM public.customers
  WHERE id = p_customer_id
  FOR UPDATE;

  IF v_account_number IS NULL THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  SELECT COALESCE(SUM(hours_delta), 0) INTO v_prev_balance
  FROM public.labor_hour_transactions
  WHERE customer_id = p_customer_id;

  v_prev_balance := COALESCE(v_prev_balance, 0);
  v_new_balance := v_prev_balance + ROUND(p_hours, 2);

  INSERT INTO public.labor_hour_transactions (
    customer_id,
    account_number,
    transaction_type,
    hours_delta,
    cost_amount,
    running_balance,
    description,
    created_by
  ) VALUES (
    p_customer_id,
    v_account_number,
    'admin_credit',
    ROUND(p_hours, 2),
    COALESCE(ROUND(p_cost, 2), 0.00),
    v_new_balance,
    BTRIM(p_reason),
    v_caller_id
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_credit_labor_hours(UUID, NUMERIC, TEXT, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_credit_labor_hours(UUID, NUMERIC, TEXT, NUMERIC) TO authenticated;

-- Auto-deduct banked hours when a completed work order has estimated_hours > 0 and customer has balance
CREATE OR REPLACE FUNCTION public.log_completed_work_order_labor()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account_number TEXT;
  v_prev_balance NUMERIC(8, 2) := 0;
  v_deduct NUMERIC(8, 2);
BEGIN
  IF NEW.status = 'completed'
     AND OLD.status IS DISTINCT FROM 'completed'
     AND NEW.customer_id IS NOT NULL
     AND COALESCE(NEW.estimated_hours, 0) > 0 THEN

    SELECT account_number INTO v_account_number
    FROM public.customers
    WHERE id = NEW.customer_id
    FOR UPDATE;

    IF v_account_number IS NULL THEN
      RETURN NEW;
    END IF;

    SELECT COALESCE(SUM(hours_delta), 0) INTO v_prev_balance
    FROM public.labor_hour_transactions
    WHERE customer_id = NEW.customer_id;

    v_prev_balance := COALESCE(v_prev_balance, 0);

    -- Only auto-deduct if the client actually has banked hours on their ledger
    IF v_prev_balance > 0 THEN
      v_deduct := ROUND(NEW.estimated_hours::NUMERIC, 2);
      INSERT INTO public.labor_hour_transactions (
        customer_id,
        account_number,
        transaction_type,
        hours_delta,
        cost_amount,
        running_balance,
        work_order_id,
        description
      ) VALUES (
        NEW.customer_id,
        v_account_number,
        'work_order_usage',
        -v_deduct,
        NULL,
        v_prev_balance - v_deduct,
        NEW.id,
        'Work Order Completed: ' || COALESCE(NEW.title, 'Service Visit')
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_work_order_labor_usage
  AFTER UPDATE OF status ON public.work_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.log_completed_work_order_labor();

COMMIT;
