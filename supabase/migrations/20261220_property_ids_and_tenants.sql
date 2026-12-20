-- Hierarchical Owner-Linked Property IDs (<OWNER_ACCOUNT_NUMBER>-P01, P02...)
-- and Structured Tenant Information (public.property_tenants) with strict RLS.
-- Idempotent migration safe to re-run.

-- ============================================================================
-- 1. ADD property_code, property_seq & ACCESS/SPEC COLUMNS TO PROPERTIES TABLES
-- ============================================================================

ALTER TABLE public.customer_properties
  ADD COLUMN IF NOT EXISTS property_seq INTEGER,
  ADD COLUMN IF NOT EXISTS property_code TEXT,
  ADD COLUMN IF NOT EXISTS gate_code TEXT,
  ADD COLUMN IF NOT EXISTS water_shutoff TEXT,
  ADD COLUMN IF NOT EXISTS gas_shutoff TEXT,
  ADD COLUMN IF NOT EXISTS breaker_panel TEXT,
  ADD COLUMN IF NOT EXISTS pet_notes TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_customer_properties_property_code
  ON public.customer_properties (property_code)
  WHERE property_code IS NOT NULL;

ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS property_seq INTEGER,
  ADD COLUMN IF NOT EXISTS property_code TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_properties_property_code
  ON public.properties (property_code)
  WHERE property_code IS NOT NULL;

-- ============================================================================
-- 2. BEFORE INSERT TRIGGERS FOR AUTOMATIC <OWNER_ACCOUNT_NUMBER>-PNN ASSIGNMENT
-- ============================================================================

CREATE OR REPLACE FUNCTION public.assign_customer_property_code()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_acct TEXT;
  v_next_seq INTEGER;
  v_candidate TEXT;
BEGIN
  IF NEW.property_code IS NOT NULL AND btrim(NEW.property_code) <> '' THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('cp_prop_seq_' || NEW.customer_id::text));

  SELECT COALESCE(
    NULLIF(btrim(cp.account_number), ''),
    (SELECT NULLIF(btrim(c.account_number), '') FROM public.customers c WHERE c.auth_user_id = NEW.customer_id LIMIT 1),
    '1000-0000'
  )
  INTO v_acct
  FROM public.customer_profiles cp
  WHERE cp.id = NEW.customer_id;

  v_acct := COALESCE(v_acct, '1000-0000');

  SELECT COALESCE(MAX(property_seq), 0) + 1
  INTO v_next_seq
  FROM public.customer_properties
  WHERE customer_id = NEW.customer_id;

  LOOP
    v_candidate := v_acct || '-P' || lpad(v_next_seq::text, 2, '0');
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.customer_properties WHERE property_code = v_candidate
    );
    v_next_seq := v_next_seq + 1;
  END LOOP;

  NEW.property_seq := v_next_seq;
  NEW.property_code := v_candidate;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_assign_customer_property_code ON public.customer_properties;
CREATE TRIGGER trg_assign_customer_property_code
  BEFORE INSERT ON public.customer_properties
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_customer_property_code();

CREATE OR REPLACE FUNCTION public.assign_crm_property_code()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_acct TEXT;
  v_auth_uid UUID;
  v_matched_code TEXT;
  v_matched_seq INTEGER;
  v_next_seq INTEGER;
  v_candidate TEXT;
BEGIN
  IF NEW.property_code IS NOT NULL AND btrim(NEW.property_code) <> '' THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('crm_prop_seq_' || COALESCE(NEW.owner_id::text, 'orphan')));

  SELECT NULLIF(btrim(c.account_number), ''), c.auth_user_id
  INTO v_acct, v_auth_uid
  FROM public.customers c
  WHERE c.id = NEW.owner_id;

  v_acct := COALESCE(v_acct, '1000-0000');

  -- If owner already has a matching customer_properties row for the same address/unit, reuse its code
  IF v_auth_uid IS NOT NULL THEN
    SELECT cp.property_code, cp.property_seq
    INTO v_matched_code, v_matched_seq
    FROM public.customer_properties cp
    WHERE cp.customer_id = v_auth_uid
      AND lower(btrim(COALESCE(cp.address_line1, ''))) = lower(btrim(COALESCE(NEW.address_line_1, '')))
      AND lower(btrim(COALESCE(cp.unit_label, ''))) = lower(btrim(COALESCE(NEW.unit_label, '')))
      AND cp.property_code IS NOT NULL
    LIMIT 1;

    IF v_matched_code IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.properties WHERE property_code = v_matched_code
    ) THEN
      NEW.property_seq := v_matched_seq;
      NEW.property_code := v_matched_code;
      RETURN NEW;
    END IF;
  END IF;

  SELECT COALESCE(MAX(property_seq), 0) + 1
  INTO v_next_seq
  FROM public.properties
  WHERE owner_id = NEW.owner_id;

  LOOP
    v_candidate := v_acct || '-P' || lpad(v_next_seq::text, 2, '0');
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.properties WHERE property_code = v_candidate
    );
    v_next_seq := v_next_seq + 1;
  END LOOP;

  NEW.property_seq := v_next_seq;
  NEW.property_code := v_candidate;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_assign_crm_property_code ON public.properties;
CREATE TRIGGER trg_assign_crm_property_code
  BEFORE INSERT ON public.properties
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_crm_property_code();

-- ============================================================================
-- 3. CHRONOLOGICAL BACKFILL FOR ALL EXISTING PROPERTIES
-- ============================================================================

DO $$
DECLARE
  r RECORD;
  v_acct TEXT;
  v_next_seq INTEGER;
  v_candidate TEXT;
BEGIN
  -- 3A. Backfill public.customer_properties in chronological created_at order
  FOR r IN
    SELECT cp.id, cp.customer_id
    FROM public.customer_properties cp
    WHERE cp.property_code IS NULL OR btrim(cp.property_code) = ''
    ORDER BY cp.customer_id, cp.created_at ASC NULLS LAST, cp.id ASC
  LOOP
    SELECT COALESCE(
      NULLIF(btrim(prof.account_number), ''),
      (SELECT NULLIF(btrim(c.account_number), '') FROM public.customers c WHERE c.auth_user_id = r.customer_id LIMIT 1),
      '1000-0000'
    )
    INTO v_acct
    FROM public.customer_profiles prof
    WHERE prof.id = r.customer_id;

    v_acct := COALESCE(v_acct, '1000-0000');

    SELECT COALESCE(MAX(property_seq), 0) + 1
    INTO v_next_seq
    FROM public.customer_properties
    WHERE customer_id = r.customer_id;

    LOOP
      v_candidate := v_acct || '-P' || lpad(v_next_seq::text, 2, '0');
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM public.customer_properties WHERE property_code = v_candidate
      );
      v_next_seq := v_next_seq + 1;
    END LOOP;

    UPDATE public.customer_properties
    SET property_seq = v_next_seq, property_code = v_candidate
    WHERE id = r.id;
  END LOOP;

  -- 3B. Backfill public.properties in chronological created_at order (matching portal code when possible)
  FOR r IN
    SELECT p.id, p.owner_id, p.address_line_1, p.unit_label, c.account_number, c.auth_user_id
    FROM public.properties p
    LEFT JOIN public.customers c ON c.id = p.owner_id
    WHERE p.property_code IS NULL OR btrim(p.property_code) = ''
    ORDER BY p.owner_id, p.created_at ASC NULLS LAST, p.id ASC
  LOOP
    v_acct := COALESCE(NULLIF(btrim(r.account_number), ''), '1000-0000');
    v_candidate := NULL;
    v_next_seq := NULL;

    IF r.auth_user_id IS NOT NULL THEN
      SELECT cp.property_code, cp.property_seq
      INTO v_candidate, v_next_seq
      FROM public.customer_properties cp
      WHERE cp.customer_id = r.auth_user_id
        AND lower(btrim(COALESCE(cp.address_line1, ''))) = lower(btrim(COALESCE(r.address_line_1, '')))
        AND lower(btrim(COALESCE(cp.unit_label, ''))) = lower(btrim(COALESCE(r.unit_label, '')))
        AND cp.property_code IS NOT NULL
      LIMIT 1;

      IF v_candidate IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.properties WHERE property_code = v_candidate
      ) THEN
        v_candidate := NULL;
        v_next_seq := NULL;
      END IF;
    END IF;

    IF v_candidate IS NULL THEN
      SELECT COALESCE(MAX(property_seq), 0) + 1
      INTO v_next_seq
      FROM public.properties
      WHERE owner_id = r.owner_id;

      LOOP
        v_candidate := v_acct || '-P' || lpad(v_next_seq::text, 2, '0');
        EXIT WHEN NOT EXISTS (
          SELECT 1 FROM public.properties WHERE property_code = v_candidate
        );
        v_next_seq := v_next_seq + 1;
      END LOOP;
    END IF;

    UPDATE public.properties
    SET property_seq = v_next_seq, property_code = v_candidate
    WHERE id = r.id;
  END LOOP;
END;
$$;

-- ============================================================================
-- 4. STRUCTURED TENANT INFORMATION (public.property_tenants) & STRICT RLS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.property_tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL REFERENCES public.customer_properties(id) ON DELETE CASCADE,
  crm_property_id UUID NULL REFERENCES public.properties(id) ON DELETE SET NULL,
  owner_id UUID NULL,
  customer_id UUID NULL REFERENCES public.customers(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  preferred_contact_method TEXT NOT NULL DEFAULT 'phone'
    CHECK (preferred_contact_method IN ('phone', 'sms', 'email')),
  occupancy_status TEXT NOT NULL DEFAULT 'occupied'
    CHECK (occupancy_status IN ('occupied', 'vacant', 'turnover')),
  lease_start DATE,
  lease_end DATE,
  allow_direct_maintenance_contact BOOLEAN NOT NULL DEFAULT true,
  entry_notice_hours INTEGER DEFAULT 24,
  access_notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_property_tenants_property_id
  ON public.property_tenants (property_id);

CREATE INDEX IF NOT EXISTS idx_property_tenants_crm_property_id
  ON public.property_tenants (crm_property_id);

CREATE INDEX IF NOT EXISTS idx_property_tenants_active
  ON public.property_tenants (property_id, is_active);

CREATE OR REPLACE FUNCTION public.touch_property_tenants_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_property_tenants_updated_at ON public.property_tenants;
CREATE TRIGGER trg_property_tenants_updated_at
  BEFORE UPDATE ON public.property_tenants
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_property_tenants_updated_at();

ALTER TABLE public.property_tenants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "property_tenants_owner_select" ON public.property_tenants;
CREATE POLICY "property_tenants_owner_select"
  ON public.property_tenants
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.customer_properties cp
      WHERE cp.id = property_tenants.property_id
        AND cp.customer_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "property_tenants_owner_insert" ON public.property_tenants;
CREATE POLICY "property_tenants_owner_insert"
  ON public.property_tenants
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.customer_properties cp
      WHERE cp.id = property_tenants.property_id
        AND cp.customer_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "property_tenants_owner_update" ON public.property_tenants;
CREATE POLICY "property_tenants_owner_update"
  ON public.property_tenants
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.customer_properties cp
      WHERE cp.id = property_tenants.property_id
        AND cp.customer_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.customer_properties cp
      WHERE cp.id = property_tenants.property_id
        AND cp.customer_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "property_tenants_owner_delete" ON public.property_tenants;
CREATE POLICY "property_tenants_owner_delete"
  ON public.property_tenants
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.customer_properties cp
      WHERE cp.id = property_tenants.property_id
        AND cp.customer_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "property_tenants_staff_all" ON public.property_tenants;
CREATE POLICY "property_tenants_staff_all"
  ON public.property_tenants
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_profiles ap
      WHERE ap.user_id = auth.uid()
        AND COALESCE(ap.is_active, true) = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.admin_profiles ap
      WHERE ap.user_id = auth.uid()
        AND COALESCE(ap.is_active, true) = true
    )
  );
