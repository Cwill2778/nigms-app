-- Preventative Maintenance Automation, Business Settings & Technician Config
-- Safe, idempotent migration

CREATE TABLE IF NOT EXISTS public.maintenance_schedules (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  customer_id UUID REFERENCES public.customers(id) ON DELETE CASCADE,
  property_id UUID REFERENCES public.properties(id) ON DELETE SET NULL,
  asset_id UUID REFERENCES public.assets(id) ON DELETE SET NULL,
  plan_tier TEXT,
  interval_months INTEGER NOT NULL DEFAULT 3,
  last_completed_date DATE,
  next_due_date DATE NOT NULL,
  seasonal_checklist JSONB DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.maintenance_schedules ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'maintenance_schedules' AND policyname = 'Staff manage maintenance schedules'
  ) THEN
    CREATE POLICY "Staff manage maintenance schedules"
    ON public.maintenance_schedules
    FOR ALL
    TO authenticated
    USING (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()))
    WITH CHECK (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.business_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  business_hours TEXT DEFAULT 'Mon–Fri 7:00 a.m.–7:00 p.m., Sat–Sun 12:00 p.m.–5:00 p.m.',
  default_tax_rate NUMERIC(5,3) DEFAULT 0.070,
  invoice_prefix TEXT DEFAULT 'NIPS-INV',
  invoice_terms TEXT DEFAULT 'Due upon receipt. 90-Day Workmanship Guarantee.',
  sms_template TEXT DEFAULT 'Hi {{first_name}}, Nailed It Property Solutions is en route for {{task}}.',
  email_template TEXT DEFAULT 'Hello {{first_name}}, your service record and invoice are ready in your Client Portal.',
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'business_settings' AND policyname = 'Staff manage business settings'
  ) THEN
    CREATE POLICY "Staff manage business settings"
    ON public.business_settings
    FOR ALL
    TO authenticated
    USING (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()))
    WITH CHECK (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()));
  END IF;
END $$;

INSERT INTO public.business_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.admin_profiles
  ADD COLUMN IF NOT EXISTS assigned_zones TEXT[] DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS skills TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS hourly_rate NUMERIC(8,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS availability TEXT DEFAULT 'Mon-Fri 8am-5pm';
