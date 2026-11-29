-- ==============================================================================
-- Migration: 20261129_live_ops.sql
-- Description: Real-time Live Ops (God's Eye View) tables, RLS, Realtime,
--              and event ingestion triggers for admin_activity_feed & tech_presence.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. CREATE admin_activity_feed + ENABLE RLS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_activity_feed (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'subscription_paid',
      'labor_pack_purchased',
      'diagnostic_paid',
      'lead_submitted',
      'work_order_updated',
      'tech_status_changed'
    )
  ),
  title TEXT NOT NULL,
  subtitle TEXT,
  amount_cents INTEGER,
  customer_id UUID,
  work_order_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_activity_feed ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_admin_activity_feed_created_at
  ON public.admin_activity_feed (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_activity_feed_event_type
  ON public.admin_activity_feed (event_type);

-- ------------------------------------------------------------------------------
-- 2. CREATE tech_presence + ENABLE RLS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tech_presence (
  tech_id UUID PRIMARY KEY REFERENCES public.admin_profiles(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'off_duty' CHECK (
    status IN ('available', 'en_route', 'on_site', 'off_duty')
  ),
  current_zone TEXT DEFAULT 'Rome',
  active_work_order_id UUID,
  last_lat DOUBLE PRECISION,
  last_lng DOUBLE PRECISION,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.tech_presence ENABLE ROW LEVEL SECURITY;

-- Seed existing admin_profiles into tech_presence
INSERT INTO public.tech_presence (tech_id, display_name, status, current_zone)
SELECT
  ap.id,
  COALESCE(NULLIF(TRIM(COALESCE(ap.first_name, '') || ' ' || COALESCE(ap.last_name, '')), ''), ap.email, 'Tech'),
  'off_duty',
  'Rome'
FROM public.admin_profiles ap
ON CONFLICT (tech_id) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY POLICIES (IDEMPOTENT, NO DROP STATEMENTS)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'admin_activity_feed' AND policyname = 'Admins can read activity feed'
  ) THEN
    CREATE POLICY "Admins can read activity feed"
      ON public.admin_activity_feed
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.admin_profiles ap
          WHERE ap.user_id = auth.uid()
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'admin_activity_feed' AND policyname = 'Service role can insert activity feed'
  ) THEN
    CREATE POLICY "Service role can insert activity feed"
      ON public.admin_activity_feed
      FOR INSERT
      TO service_role
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tech_presence' AND policyname = 'Admins can read tech presence'
  ) THEN
    CREATE POLICY "Admins can read tech presence"
      ON public.tech_presence
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.admin_profiles ap
          WHERE ap.user_id = auth.uid()
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tech_presence' AND policyname = 'Admins can insert own tech presence'
  ) THEN
    CREATE POLICY "Admins can insert own tech presence"
      ON public.tech_presence
      FOR INSERT
      TO authenticated
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.admin_profiles ap
          WHERE ap.id = tech_presence.tech_id
            AND ap.user_id = auth.uid()
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tech_presence' AND policyname = 'Admins can update own tech presence'
  ) THEN
    CREATE POLICY "Admins can update own tech presence"
      ON public.tech_presence
      FOR UPDATE
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.admin_profiles ap
          WHERE ap.id = tech_presence.tech_id
            AND ap.user_id = auth.uid()
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.admin_profiles ap
          WHERE ap.id = tech_presence.tech_id
            AND ap.user_id = auth.uid()
        )
      );
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 4. ENABLE SUPABASE REALTIME REPLICATION
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.admin_activity_feed;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.tech_presence;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.work_orders;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ------------------------------------------------------------------------------
-- 5. EVENT INGESTION TRIGGERS -> admin_activity_feed
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.log_nyp_lead_activity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.admin_activity_feed (
    event_type,
    title,
    subtitle,
    amount_cents,
    metadata
  ) VALUES (
    'lead_submitted',
    'New Budget Quote: ' || COALESCE(NEW.customer_name, 'Visitor'),
    LEFT(COALESCE(NEW.description, 'Name Your Price submission'), 140),
    NEW.offered_price,
    jsonb_build_object('source', 'name_your_price', 'nyp_id', NEW.id)
  );
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_nyp_activity_feed
  AFTER INSERT ON public.name_your_price
  FOR EACH ROW
  EXECUTE FUNCTION public.log_nyp_lead_activity();

CREATE OR REPLACE FUNCTION public.log_contact_lead_activity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.admin_activity_feed (
    event_type,
    title,
    subtitle,
    metadata
  ) VALUES (
    'lead_submitted',
    'New Contact Request: ' || COALESCE(NEW.name, 'Visitor'),
    COALESCE(NEW.interest, 'Free Photo/Video Estimate'),
    jsonb_build_object('source', 'contact_submissions', 'contact_id', NEW.id, 'phone', NEW.phone)
  );
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_contact_activity_feed
  AFTER INSERT ON public.contact_submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.log_contact_lead_activity();

CREATE OR REPLACE FUNCTION public.log_work_order_activity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (TG_OP = 'INSERT') OR (NEW.status IS DISTINCT FROM OLD.status) OR (NEW.assigned_technician IS DISTINCT FROM OLD.assigned_technician) THEN
    INSERT INTO public.admin_activity_feed (
      event_type,
      title,
      subtitle,
      customer_id,
      work_order_id,
      metadata
    ) VALUES (
      'work_order_updated',
      CASE
        WHEN TG_OP = 'INSERT' THEN 'Work Order Created: ' || COALESCE(NEW.title, 'Untitled')
        ELSE 'Work Order ' || UPPER(REPLACE(COALESCE(NEW.status, 'updated'), '_', ' ')) || ': ' || COALESCE(NEW.title, 'Untitled')
      END,
      COALESCE('Tech: ' || NULLIF(NEW.assigned_technician, ''), 'Unassigned') || ' · Priority: ' || UPPER(COALESCE(NEW.priority, 'routine')),
      NEW.customer_id,
      NEW.id,
      jsonb_build_object('status', NEW.status, 'assigned_technician', NEW.assigned_technician)
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_work_order_activity_feed
  AFTER INSERT OR UPDATE OF status, assigned_technician ON public.work_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.log_work_order_activity();

CREATE OR REPLACE FUNCTION public.log_tech_presence_activity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (NEW.status IS DISTINCT FROM OLD.status) OR (NEW.current_zone IS DISTINCT FROM OLD.current_zone) THEN
    INSERT INTO public.admin_activity_feed (
      event_type,
      title,
      subtitle,
      work_order_id,
      metadata
    ) VALUES (
      'tech_status_changed',
      COALESCE(NEW.display_name, 'Tech') || ' is ' || REPLACE(NEW.status, '_', ' '),
      'Zone: ' || COALESCE(NEW.current_zone, 'Rome'),
      NEW.active_work_order_id,
      jsonb_build_object('tech_id', NEW.tech_id, 'status', NEW.status, 'zone', NEW.current_zone)
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_tech_presence_activity_feed
  AFTER UPDATE OF status, current_zone ON public.tech_presence
  FOR EACH ROW
  EXECUTE FUNCTION public.log_tech_presence_activity();

COMMIT;
