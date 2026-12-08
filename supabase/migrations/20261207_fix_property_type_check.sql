-- ==============================================================================
-- Migration: 20261207_fix_property_type_check.sql
-- Description:
--   Update customer_properties_property_type_check (and any properties check)
--   to allow both legacy values ('residential', 'commercial', 'multi-unit')
--   and new CRM values ('single_family', 'multi_unit') so timesheet sync,
--   multi-unit property creation, and client account claiming never fail.
-- ==============================================================================

BEGIN;

ALTER TABLE public.customer_properties
  DROP CONSTRAINT IF EXISTS customer_properties_property_type_check;

ALTER TABLE public.customer_properties
  ADD CONSTRAINT customer_properties_property_type_check
  CHECK (
    property_type IS NULL
    OR LOWER(BTRIM(property_type)) IN (
      'residential',
      'commercial',
      'multi-unit',
      'single_family',
      'multi_unit'
    )
  );

ALTER TABLE public.properties
  DROP CONSTRAINT IF EXISTS properties_property_type_check;

ALTER TABLE public.properties
  ADD CONSTRAINT properties_property_type_check
  CHECK (
    property_type IS NULL
    OR LOWER(BTRIM(property_type)) IN (
      'residential',
      'commercial',
      'multi-unit',
      'single_family',
      'multi_unit'
    )
  );

COMMIT;
