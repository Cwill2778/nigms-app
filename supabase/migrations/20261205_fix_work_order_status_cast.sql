-- ==============================================================================
-- Migration: 20261205_fix_work_order_status_cast.sql
-- Description: Fix "invalid input value for enum work_order_status: 'updated'"
--              in log_work_order_activity() by casting NEW.status::TEXT and
--              NEW.priority::TEXT before COALESCE().
-- ==============================================================================

BEGIN;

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
        ELSE 'Work Order ' || UPPER(REPLACE(COALESCE(NEW.status::TEXT, 'updated'), '_', ' ')) || ': ' || COALESCE(NEW.title, 'Untitled')
      END,
      COALESCE('Tech: ' || NULLIF(NEW.assigned_technician, ''), 'Unassigned') || ' · Priority: ' || UPPER(COALESCE(NEW.priority::TEXT, 'routine')),
      NEW.customer_id,
      NEW.id,
      jsonb_build_object('status', NEW.status::TEXT, 'assigned_technician', NEW.assigned_technician)
    );
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
