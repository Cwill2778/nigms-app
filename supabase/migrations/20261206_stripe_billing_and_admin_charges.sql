-- ==============================================================================
-- Migration: 20261206_stripe_billing_and_admin_charges.sql
-- Description:
--   1. Add stripe_customer_id to public.customers and public.customer_profiles.
--   2. Add Stripe payment tracking columns to public.invoices
--      (stripe_invoice_id, stripe_checkout_session_id, payment_url,
--       payment_method, paid_at, plan_id, block_hours).
--   3. Allow authenticated clients to SELECT their own public.invoices and
--      public.invoice_line_items so /dashboard displays pending "Pay Now" charges.
-- ==============================================================================

BEGIN;

-- 1. Stripe Customer ID on customers & customer_profiles
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_stripe_customer_id
  ON public.customers (stripe_customer_id)
  WHERE stripe_customer_id IS NOT NULL;

ALTER TABLE public.customer_profiles
  ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_customer_profiles_stripe_customer_id
  ON public.customer_profiles (stripe_customer_id)
  WHERE stripe_customer_id IS NOT NULL;

-- 2. Stripe & Offline Payment Columns on public.invoices
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS stripe_invoice_id TEXT,
  ADD COLUMN IF NOT EXISTS stripe_checkout_session_id TEXT,
  ADD COLUMN IF NOT EXISTS payment_url TEXT,
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS plan_id TEXT,
  ADD COLUMN IF NOT EXISTS block_hours NUMERIC(8, 2);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'invoices_payment_method_check'
  ) THEN
    ALTER TABLE public.invoices
      ADD CONSTRAINT invoices_payment_method_check
      CHECK (
        payment_method IS NULL OR payment_method IN (
          'stripe_checkout', 'stripe_card', 'cash', 'check', 'zelle', 'venmo', 'other'
        )
      );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_stripe_invoice_id
  ON public.invoices (stripe_invoice_id)
  WHERE stripe_invoice_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_stripe_checkout_session_id
  ON public.invoices (stripe_checkout_session_id)
  WHERE stripe_checkout_session_id IS NOT NULL;

-- 3. Client SELECT RLS on public.invoices & public.invoice_line_items
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Clients read own CRM invoices" ON public.invoices;
CREATE POLICY "Clients read own CRM invoices"
  ON public.invoices
  FOR SELECT
  TO authenticated
  USING (
    customer_id IN (
      SELECT c.id FROM public.customers c
      WHERE c.auth_user_id = auth.uid()
         OR (c.email IS NOT NULL AND LOWER(c.email) = LOWER(COALESCE(auth.jwt()->>'email', '')))
    )
  );

ALTER TABLE public.invoice_line_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Clients read own CRM invoice line items" ON public.invoice_line_items;
CREATE POLICY "Clients read own CRM invoice line items"
  ON public.invoice_line_items
  FOR SELECT
  TO authenticated
  USING (
    invoice_id IN (
      SELECT i.id FROM public.invoices i
      JOIN public.customers c ON c.id = i.customer_id
      WHERE c.auth_user_id = auth.uid()
         OR (c.email IS NOT NULL AND LOWER(c.email) = LOWER(COALESCE(auth.jwt()->>'email', '')))
    )
  );

COMMIT;
