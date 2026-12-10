-- ==============================================================================
-- Migration: 20261210_storage_heif_support.sql
-- Description:
--   Ensure nyp-attachments and property-records storage buckets allow mobile
--   HEIC/HEIF photos and application/octet-stream fallback when mobile browsers
--   report an empty MIME type.
-- ==============================================================================

BEGIN;

UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
  'application/octet-stream',
  'video/mp4',
  'video/quicktime',
  'video/webm'
]
WHERE id = 'nyp-attachments'
  AND allowed_mime_types IS NOT NULL;

UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
  'application/octet-stream',
  'application/pdf'
]
WHERE id = 'property-records'
  AND allowed_mime_types IS NOT NULL;

COMMIT;
