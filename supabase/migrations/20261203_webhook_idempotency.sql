-- DB-level idempotency for Stripe webhook provisioning (B-03)
ALTER TABLE public.labor_hour_transactions
  ADD COLUMN IF NOT EXISTS stripe_event_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_labor_hour_tx_stripe_event_id
  ON public.labor_hour_transactions (stripe_event_id)
  WHERE stripe_event_id IS NOT NULL;

ALTER TABLE public.admin_activity_feed
  ADD COLUMN IF NOT EXISTS stripe_event_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_activity_feed_stripe_event_id
  ON public.admin_activity_feed (stripe_event_id)
  WHERE stripe_event_id IS NOT NULL;
