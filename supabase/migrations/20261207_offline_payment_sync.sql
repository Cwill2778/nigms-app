-- ==============================================================================
-- Migration: 20261207_offline_payment_sync.sql
-- Description:
--   1. Create canonical public.payment_records ledger for offline payments
--      (Cash, Check, CashApp, Zelle, Venmo, etc.) linked to customers,
--      invoices, and legacy_timesheets with strict idempotency on
--      (source_type, source_id).
--   2. Enable RLS: staff FOR ALL, clients FOR SELECT on their own rows.
--   3. Extend admin_activity_feed event_type check to allow 'offline_payment'.
--   4. Safely backfill existing paid legacy_timesheets and paid offline
--      invoices (ON CONFLICT DO NOTHING).
-- ==============================================================================

BEGIN;

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS payment_method TEXT NULL;

CREATE TABLE IF NOT EXISTS public.payment_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  client_account_number TEXT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('timesheet', 'invoice', 'manual')),
  source_id UUID NOT NULL,
  timesheet_id UUID NULL REFERENCES public.legacy_timesheets(id) ON DELETE CASCADE,
  invoice_id UUID NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  reference_label TEXT NULL,
  description TEXT NOT NULL,
  amount_cents INTEGER NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'Check',
  payment_source TEXT NOT NULL DEFAULT 'offline' CHECK (payment_source IN ('offline', 'stripe')),
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'void', 'refunded')),
  paid_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT payment_records_source_unique UNIQUE (source_type, source_id)
);

CREATE INDEX IF NOT EXISTS idx_payment_records_customer_paid
  ON public.payment_records (customer_id, paid_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_records_status_paid_at
  ON public.payment_records (status, paid_at DESC);

ALTER TABLE public.payment_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff full access payment_records" ON public.payment_records;
CREATE POLICY "Staff full access payment_records"
  ON public.payment_records
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.admin_profiles ap
      WHERE ap.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.admin_profiles ap
      WHERE ap.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Clients read own payment_records" ON public.payment_records;
CREATE POLICY "Clients read own payment_records"
  ON public.payment_records
  FOR SELECT
  TO authenticated
  USING (
    customer_id IN (
      SELECT c.id FROM public.customers c
      WHERE c.auth_user_id = auth.uid()
    )
  );

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.payment_records;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;

-- Allow 'offline_payment' in admin_activity_feed
ALTER TABLE public.admin_activity_feed
  DROP CONSTRAINT IF EXISTS admin_activity_feed_event_type_check;

ALTER TABLE public.admin_activity_feed
  ADD CONSTRAINT admin_activity_feed_event_type_check
  CHECK (
    event_type IN (
      'subscription_paid',
      'labor_pack_purchased',
      'diagnostic_paid',
      'offline_payment',
      'lead_submitted',
      'work_order_updated',
      'tech_status_changed'
    )
  );

-- Safe historical backfill: paid legacy_timesheets
INSERT INTO public.payment_records (
  customer_id,
  client_account_number,
  source_type,
  source_id,
  timesheet_id,
  reference_label,
  description,
  amount_cents,
  payment_method,
  payment_source,
  status,
  paid_at
)
SELECT
  lt.customer_id,
  c.account_number,
  'timesheet',
  lt.id,
  lt.id,
  'Timesheet WE ' || lt.week_ending::TEXT,
  'Weekly Timesheet (' || COALESCE(lt.cycle_label, 'Standard') || ') — ' || ROUND(COALESCE(lt.total_hours, 0), 2)::TEXT || ' hrs',
  ROUND(COALESCE(lt.net_total, 0) * 100)::INTEGER,
  COALESCE(NULLIF(BTRIM(lt.payment_method), ''), 'Check'),
  'offline',
  'paid',
  COALESCE(lt.updated_at, lt.created_at, now())
FROM public.legacy_timesheets lt
JOIN public.customers c ON c.id = lt.customer_id
WHERE lt.status = 'paid'
ON CONFLICT (source_type, source_id) DO NOTHING;

-- Safe historical backfill: paid CRM invoices not already recorded via Stripe
INSERT INTO public.payment_records (
  customer_id,
  client_account_number,
  source_type,
  source_id,
  invoice_id,
  reference_label,
  description,
  amount_cents,
  payment_method,
  payment_source,
  status,
  paid_at
)
SELECT
  i.customer_id,
  COALESCE(NULLIF(BTRIM(i.account_number), ''), c.account_number),
  'invoice',
  i.id,
  i.id,
  i.invoice_number,
  COALESCE(NULLIF(BTRIM(i.notes), ''), 'Service Invoice ' || i.invoice_number),
  ROUND(COALESCE(i.total_due, 0) * 100)::INTEGER,
  COALESCE(NULLIF(BTRIM(i.payment_method), ''), 'Offline'),
  'offline',
  'paid',
  COALESCE(i.updated_at, i.created_at, now())
FROM public.invoices i
JOIN public.customers c ON c.id = i.customer_id
WHERE i.status = 'paid'
  AND NOT EXISTS (
    SELECT 1 FROM public.billing_invoices bi
    WHERE bi.invoice_number = i.invoice_number
      AND bi.stripe_invoice_id IS NOT NULL
      AND bi.stripe_invoice_id NOT LIKE 'offline-%'
  )
ON CONFLICT (source_type, source_id) DO NOTHING;

COMMIT;
