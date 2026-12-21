-- ==============================================================================
-- Migration: 20261221_vault_property_records_rls_sync.sql
-- Description:
--   Ensure every client-owned Vault record in public.property_records resolves
--   reliably for accounts like 1010-9634 across auth_user_id, customer_id,
--   account_number, matching CRM property addresses, source_invoice_id, and
--   source_timesheet_key, and add canonical SECURITY DEFINER RPC
--   public.get_my_vault_records(p_property_id UUID DEFAULT NULL).
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.get_my_portal_property_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH my_ctx AS (
    SELECT
      auth.uid() AS uid,
      NULLIF(LOWER(BTRIM(COALESCE(
        auth.jwt()->>'email',
        (SELECT cp.email FROM public.customer_profiles cp WHERE cp.id = auth.uid() LIMIT 1),
        ''
      ))), '') AS norm_email
  ),
  my_customers AS (
    SELECT c.id, c.auth_user_id, NULLIF(BTRIM(c.account_number), '') AS account_number
    FROM public.customers c
    WHERE c.id IN (SELECT public.get_my_customer_ids())
  ),
  my_accts AS (
    SELECT account_number AS acct FROM my_customers WHERE account_number IS NOT NULL
    UNION
    SELECT NULLIF(BTRIM(cp.account_number), '') AS acct
    FROM public.customer_profiles cp
    WHERE cp.id = auth.uid() AND NULLIF(BTRIM(cp.account_number), '') IS NOT NULL
  )
  SELECT DISTINCT p.id
  FROM public.customer_properties p
  CROSS JOIN my_ctx ctx
  WHERE ctx.uid IS NOT NULL
    AND (
      p.customer_id = ctx.uid
      OR p.customer_id IN (SELECT id FROM my_customers)
      OR p.customer_id IN (SELECT auth_user_id FROM my_customers WHERE auth_user_id IS NOT NULL)
      OR (
        ctx.norm_email IS NOT NULL
        AND p.customer_id IN (
          SELECT prof.id
          FROM public.customer_profiles prof
          WHERE prof.email IS NOT NULL
            AND LOWER(BTRIM(prof.email)) = ctx.norm_email
        )
      )
      OR p.customer_id IN (
        SELECT prof.id
        FROM public.customer_profiles prof
        WHERE prof.account_number IS NOT NULL
          AND BTRIM(prof.account_number) IN (SELECT acct FROM my_accts)
      )
      OR EXISTS (
        SELECT 1
        FROM my_accts a
        WHERE p.property_code IS NOT NULL
          AND p.property_code LIKE a.acct || '-P%'
      )
      OR EXISTS (
        SELECT 1
        FROM public.properties crmp
        WHERE crmp.owner_id IN (SELECT id FROM my_customers)
          AND LOWER(BTRIM(COALESCE(p.address_line1, ''))) <> ''
          AND LOWER(BTRIM(COALESCE(p.address_line1, ''))) = LOWER(BTRIM(COALESCE(crmp.address_line_1, '')))
          AND LOWER(BTRIM(COALESCE(p.unit_label, ''))) = LOWER(BTRIM(COALESCE(crmp.unit_label, '')))
      )
    );
$$;

GRANT EXECUTE ON FUNCTION public.get_my_portal_property_ids() TO authenticated;

-- Update client SELECT RLS on property_records and record_attachments to also match invoice/timesheet-owned records
DO $$
BEGIN
  IF to_regclass('public.property_records') IS NOT NULL THEN
    ALTER TABLE public.property_records ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "property_records_customer_select" ON public.property_records;
    CREATE POLICY "property_records_customer_select"
      ON public.property_records
      FOR SELECT TO authenticated
      USING (
        property_id IN (SELECT public.get_my_portal_property_ids())
        OR (
          source_invoice_id IS NOT NULL
          AND source_invoice_id IN (
            SELECT i.id
            FROM public.invoices i
            WHERE i.customer_id = auth.uid()
               OR i.customer_id IN (SELECT public.get_my_customer_ids())
          )
        )
        OR (
          source_timesheet_key IS NOT NULL
          AND SPLIT_PART(source_timesheet_key, ':', 1) IN (
            SELECT lt.id::TEXT
            FROM public.legacy_timesheets lt
            WHERE lt.customer_id = auth.uid()
               OR lt.customer_id IN (SELECT public.get_my_customer_ids())
          )
        )
      );
  END IF;

  IF to_regclass('public.record_attachments') IS NOT NULL THEN
    ALTER TABLE public.record_attachments ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "record_attachments_customer_select" ON public.record_attachments;
    CREATE POLICY "record_attachments_customer_select"
      ON public.record_attachments
      FOR SELECT TO authenticated
      USING (
        record_id IN (
          SELECT pr.id
          FROM public.property_records pr
          WHERE pr.property_id IN (SELECT public.get_my_portal_property_ids())
             OR (
               pr.source_invoice_id IS NOT NULL
               AND pr.source_invoice_id IN (
                 SELECT i.id
                 FROM public.invoices i
                 WHERE i.customer_id = auth.uid()
                    OR i.customer_id IN (SELECT public.get_my_customer_ids())
               )
             )
             OR (
               pr.source_timesheet_key IS NOT NULL
               AND SPLIT_PART(pr.source_timesheet_key, ':', 1) IN (
                 SELECT lt.id::TEXT
                 FROM public.legacy_timesheets lt
                 WHERE lt.customer_id = auth.uid()
                    OR lt.customer_id IN (SELECT public.get_my_customer_ids())
               )
             )
        )
      );
  END IF;
END $$;

-- Canonical SECURITY DEFINER RPC for fetching all client-owned Vault records with property metadata & attachments
CREATE OR REPLACE FUNCTION public.get_my_vault_records(p_property_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH my_prop_ids AS (
    SELECT t.id FROM public.get_my_portal_property_ids() AS t(id)
  ),
  my_cust_ids AS (
    SELECT t.id FROM public.get_my_customer_ids() AS t(id)
  ),
  matched_records AS (
    SELECT pr.*
    FROM public.property_records pr
    WHERE auth.uid() IS NOT NULL
      AND (
        pr.property_id IN (SELECT id FROM my_prop_ids)
        OR (
          pr.source_invoice_id IS NOT NULL
          AND pr.source_invoice_id IN (
            SELECT i.id
            FROM public.invoices i
            WHERE i.customer_id = auth.uid()
               OR i.customer_id IN (SELECT id FROM my_cust_ids)
          )
        )
        OR (
          pr.source_timesheet_key IS NOT NULL
          AND SPLIT_PART(pr.source_timesheet_key, ':', 1) IN (
            SELECT lt.id::TEXT
            FROM public.legacy_timesheets lt
            WHERE lt.customer_id = auth.uid()
               OR lt.customer_id IN (SELECT id FROM my_cust_ids)
          )
        )
      )
      AND (p_property_id IS NULL OR pr.property_id = p_property_id)
    ORDER BY pr.service_date DESC NULLS LAST, pr.created_at DESC
  )
  SELECT COALESCE(
    jsonb_agg(
      to_jsonb(r)
      || jsonb_build_object(
        'customer_properties',
        (
          SELECT to_jsonb(cp)
          FROM public.customer_properties cp
          WHERE cp.id = r.property_id
          LIMIT 1
        ),
        'record_attachments',
        COALESCE(
          (
            SELECT jsonb_agg(to_jsonb(ra) ORDER BY ra.created_at ASC)
            FROM public.record_attachments ra
            WHERE ra.record_id = r.id
          ),
          '[]'::jsonb
        )
      )
      ORDER BY r.service_date DESC NULLS LAST, r.created_at DESC
    ),
    '[]'::jsonb
  )
  FROM matched_records r;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_vault_records(UUID) TO authenticated;

COMMIT;
