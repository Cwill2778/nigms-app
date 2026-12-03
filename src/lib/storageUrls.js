import { supabase } from './supabase';

/**
 * Resolves a storage path or legacy Supabase URL to a short-lived signed URL.
 */
export async function resolveSignedUrl(rawPath, defaultBucket = 'property-records', expiresIn = 3600) {
  if (!rawPath) return '';
  if (rawPath.startsWith('http://') || rawPath.startsWith('https://')) {
    const match = rawPath.match(/\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/(.+?)(?:\?|$)/);
    if (!match) return rawPath;
    const [, bucket, objPath] = match;
    const { data } = await supabase.storage.from(bucket).createSignedUrl(decodeURIComponent(objPath), expiresIn);
    return data?.signedUrl || rawPath;
  }
  const { data } = await supabase.storage.from(defaultBucket).createSignedUrl(rawPath, expiresIn);
  return data?.signedUrl || '';
}
