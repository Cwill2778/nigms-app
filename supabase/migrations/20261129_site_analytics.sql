-- ==============================================================================
-- Migration: 20261129_site_analytics.sql
-- Description: First-party visitor analytics (site_sessions, site_events),
--              admin-only SELECT RLS, and SECURITY DEFINER ingestion RPC.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. CREATE site_sessions + ENABLE RLS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.site_sessions (
  session_id UUID PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  referrer TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  landing_page TEXT NOT NULL,
  exit_page TEXT NOT NULL,
  device_type TEXT NOT NULL CHECK (device_type IN ('mobile', 'tablet', 'desktop')),
  os TEXT NOT NULL DEFAULT 'Unknown',
  browser TEXT NOT NULL DEFAULT 'Unknown',
  viewport_width INTEGER NOT NULL DEFAULT 0,
  page_count INTEGER NOT NULL DEFAULT 1,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.site_sessions ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_site_sessions_started_at
  ON public.site_sessions (started_at DESC);

-- ------------------------------------------------------------------------------
-- 2. CREATE site_events + ENABLE RLS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.site_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.site_sessions(session_id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (
    event_type IN ('page_view', 'click', 'form_start', 'form_submit', 'scroll_depth', 'page_exit')
  ),
  page_path TEXT NOT NULL,
  element_label TEXT,
  target_href TEXT,
  dwell_seconds INTEGER,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.site_events ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_site_events_created_at
  ON public.site_events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_site_events_page_path
  ON public.site_events (page_path);

CREATE INDEX IF NOT EXISTS idx_site_events_event_type
  ON public.site_events (event_type);

-- ------------------------------------------------------------------------------
-- 3. RLS POLICIES (ADMIN-ONLY SELECT)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'site_sessions' AND policyname = 'Admins can read site sessions'
  ) THEN
    CREATE POLICY "Admins can read site sessions"
      ON public.site_sessions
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
    WHERE schemaname = 'public' AND tablename = 'site_events' AND policyname = 'Admins can read site events'
  ) THEN
    CREATE POLICY "Admins can read site events"
      ON public.site_events
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.admin_profiles ap
          WHERE ap.user_id = auth.uid()
        )
      );
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 4. SECURITY DEFINER INGESTION RPC FOR ANONYMOUS VISITORS
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_site_analytics(
  p_session JSONB,
  p_events JSONB DEFAULT '[]'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session_id UUID;
  v_page_views INTEGER := 0;
  v_ev JSONB;
  v_ev_type TEXT;
BEGIN
  v_session_id := (p_session->>'session_id')::UUID;
  IF v_session_id IS NULL THEN
    RETURN;
  END IF;

  -- Count page_view events in this batch
  SELECT COUNT(*) INTO v_page_views
  FROM jsonb_array_elements(COALESCE(p_events, '[]'::jsonb)) AS elem
  WHERE elem->>'event_type' = 'page_view';

  INSERT INTO public.site_sessions (
    session_id,
    visitor_id,
    referrer,
    utm_source,
    utm_medium,
    utm_campaign,
    landing_page,
    exit_page,
    device_type,
    os,
    browser,
    viewport_width,
    page_count,
    duration_seconds,
    started_at,
    last_seen_at
  ) VALUES (
    v_session_id,
    COALESCE(p_session->>'visitor_id', 'anon'),
    NULLIF(p_session->>'referrer', ''),
    NULLIF(p_session->>'utm_source', ''),
    NULLIF(p_session->>'utm_medium', ''),
    NULLIF(p_session->>'utm_campaign', ''),
    COALESCE(NULLIF(p_session->>'landing_page', ''), '/'),
    COALESCE(NULLIF(p_session->>'exit_page', ''), '/'),
    CASE
      WHEN p_session->>'device_type' IN ('mobile', 'tablet', 'desktop') THEN p_session->>'device_type'
      ELSE 'desktop'
    END,
    COALESCE(NULLIF(p_session->>'os', ''), 'Unknown'),
    COALESCE(NULLIF(p_session->>'browser', ''), 'Unknown'),
    COALESCE((p_session->>'viewport_width')::INTEGER, 0),
    GREATEST(1, v_page_views),
    GREATEST(0, COALESCE((p_session->>'duration_seconds')::INTEGER, 0)),
    now(),
    now()
  )
  ON CONFLICT (session_id) DO UPDATE SET
    exit_page = COALESCE(NULLIF(EXCLUDED.exit_page, ''), site_sessions.exit_page),
    viewport_width = CASE WHEN EXCLUDED.viewport_width > 0 THEN EXCLUDED.viewport_width ELSE site_sessions.viewport_width END,
    page_count = site_sessions.page_count + v_page_views,
    duration_seconds = GREATEST(site_sessions.duration_seconds, EXCLUDED.duration_seconds),
    last_seen_at = now();

  IF jsonb_typeof(p_events) = 'array' THEN
    FOR v_ev IN SELECT * FROM jsonb_array_elements(p_events)
    LOOP
      v_ev_type := v_ev->>'event_type';
      IF v_ev_type IN ('page_view', 'click', 'form_start', 'form_submit', 'scroll_depth', 'page_exit') THEN
        INSERT INTO public.site_events (
          session_id,
          event_type,
          page_path,
          element_label,
          target_href,
          dwell_seconds,
          metadata
        ) VALUES (
          v_session_id,
          v_ev_type,
          COALESCE(NULLIF(v_ev->>'page_path', ''), '/'),
          NULLIF(LEFT(v_ev->>'element_label', 160), ''),
          NULLIF(LEFT(v_ev->>'target_href', 300), ''),
          CASE WHEN v_ev->>'dwell_seconds' IS NOT NULL THEN GREATEST(0, (v_ev->>'dwell_seconds')::INTEGER) ELSE NULL END,
          COALESCE(v_ev->'metadata', '{}'::jsonb)
        );
      END IF;
    END LOOP;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.record_site_analytics(JSONB, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_site_analytics(JSONB, JSONB) TO anon, authenticated;

COMMIT;
