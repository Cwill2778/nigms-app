import { supabase } from './supabase';

function extractBucketAndPath(rawPath, defaultBucket = 'property-records') {
  if (!rawPath) return null;
  if (rawPath.startsWith('http://') || rawPath.startsWith('https://')) {
    const match = rawPath.match(/\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/(.+?)(?:\?|$)/);
    if (!match) return { externalUrl: rawPath };
    return { bucket: match[1], path: decodeURIComponent(match[2]) };
  }
  return { bucket: defaultBucket, path: rawPath };
}

/**
 * Resolves a storage path or legacy Supabase URL to a 10-minute (600s) audited signed URL
 * via the `get-signed-media-url` Edge Function.
 */
export async function resolveSignedUrl(rawPath, defaultBucket = 'property-records', expiresIn = 600, customerId = null) {
  const parsed = extractBucketAndPath(rawPath, defaultBucket);
  if (!parsed) return '';
  if (parsed.externalUrl) return parsed.externalUrl;

  const { data, error } = await supabase.functions.invoke('get-signed-media-url', {
    body: {
      bucket_name: parsed.bucket,
      file_path: parsed.path,
      expires_in: Math.min(600, Math.max(60, Number(expiresIn) || 600)),
      ...(customerId ? { customer_id: customerId } : {}),
    },
  });

  if (error || !data?.signedUrl) {
    return '';
  }
  return data.signedUrl;
}

/**
 * Batch-resolves multiple storage paths in a single audited `get-signed-media-url` call.
 */
export async function resolveSignedUrlsBatch(rawPaths = [], defaultBucket = 'property-records', customerId = null) {
  const map = {};
  const byBucket = new Map();

  for (const raw of rawPaths) {
    const parsed = extractBucketAndPath(raw, defaultBucket);
    if (!parsed) continue;
    if (parsed.externalUrl) {
      map[raw] = parsed.externalUrl;
      continue;
    }
    if (!byBucket.has(parsed.bucket)) byBucket.set(parsed.bucket, []);
    byBucket.get(parsed.bucket).push({ raw, path: parsed.path });
  }

  for (const [bucket, items] of byBucket.entries()) {
    const uniquePaths = Array.from(new Set(items.map((i) => i.path)));
    if (uniquePaths.length === 0) continue;
    const { data, error } = await supabase.functions.invoke('get-signed-media-url', {
      body: {
        bucket_name: bucket,
        paths: uniquePaths,
        ...(customerId ? { customer_id: customerId } : {}),
      },
    });
    if (!error && data?.signedUrls) {
      for (const item of items) {
        if (data.signedUrls[item.path]) {
          map[item.raw] = data.signedUrls[item.path];
        }
      }
    }
  }

  return map;
}
