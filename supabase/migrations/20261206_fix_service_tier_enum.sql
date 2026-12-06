-- ==============================================================================
-- Migration: 20261206_fix_service_tier_enum.sql
-- Description: Ensure public.service_tier enum includes all canonical tier
--              values ('none', 'core', 'advanced', 'premier') used by /admin,
--              Stripe billing, and customer subscriptions.
-- Note: ALTER TYPE ... ADD VALUE must run outside a BEGIN/COMMIT block.
-- ==============================================================================

ALTER TYPE public.service_tier ADD VALUE IF NOT EXISTS 'none';
ALTER TYPE public.service_tier ADD VALUE IF NOT EXISTS 'core';
ALTER TYPE public.service_tier ADD VALUE IF NOT EXISTS 'advanced';
ALTER TYPE public.service_tier ADD VALUE IF NOT EXISTS 'premier';
