import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIGNED_URL_EXPIRES_SECONDS = 600; // 10 minutes
const ALLOWED_BUCKETS = new Set(["property-records", "nyp-attachments"]);

function isSafeStoragePath(filePath: string): boolean {
  if (!filePath || filePath.startsWith("/") || filePath.includes("\\") || filePath.includes("\0")) {
    return false;
  }
  const segments = filePath.split("/");
  return segments.every((seg) => seg !== "" && seg !== "." && seg !== "..");
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getClientIp(req: Request): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || null;
}

function sanitizeUuid(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return UUID_REGEX.test(trimmed) ? trimmed : null;
}

async function isClientAuthorizedForPath(
  supabaseAdmin: ReturnType<typeof createClient>,
  userId: string,
  crmCustomerId: string | null,
  filePath: string
): Promise<boolean> {
  if (!isSafeStoragePath(filePath)) return false;
  if (filePath.startsWith(`work-orders/${userId}/`) || filePath.startsWith(`${userId}/`)) {
    return true;
  }
  if (crmCustomerId && (filePath.startsWith(`${crmCustomerId}/`) || filePath.startsWith(`work-orders/${crmCustomerId}/`))) {
    return true;
  }

  // Check if the path belongs to one of the client's property_records -> record_attachments
  const { data: attRows } = await supabaseAdmin
    .from("record_attachments")
    .select("record_id, property_records!inner(property_id, customer_properties!inner(customer_id))")
    .eq("file_path", filePath)
    .limit(5);

  if (Array.isArray(attRows)) {
    for (const row of attRows as Array<{ property_records?: { customer_properties?: { customer_id?: string } } }>) {
      const ownerId = row?.property_records?.customer_properties?.customer_id;
      if (ownerId && (ownerId === userId || (crmCustomerId && ownerId === crmCustomerId))) {
        return true;
      }
    }
  }

  return false;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

  const ipAddress = getClientIp(req);
  const userAgent = req.headers.get("user-agent") || null;

  try {
    const payload = await req.json().catch(() => ({}));
    const bucketName = String(payload?.bucket_name || "property-records").trim();
    if (!ALLOWED_BUCKETS.has(bucketName)) {
      return jsonResponse({ error: "Unsupported storage bucket." }, 400);
    }
    const singlePath = typeof payload?.file_path === "string" ? payload.file_path.trim() : "";
    const batchPaths: string[] = Array.isArray(payload?.paths)
      ? payload.paths.map((p: unknown) => String(p || "").trim()).filter(Boolean)
      : [];
    const requestedPaths = singlePath ? [singlePath] : batchPaths;
    const customerId = sanitizeUuid(payload?.customer_id);

    if (requestedPaths.length === 0) {
      return jsonResponse({ error: "file_path or paths is required." }, 400);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      await supabaseAdmin.from("media_access_logs").insert(
        requestedPaths.map((fp) => ({
          viewer_user_id: null,
          viewer_role: "anonymous",
          bucket_name: bucketName,
          file_path: fp,
          customer_id: customerId,
          status: "denied",
          ip_address: ipAddress,
          user_agent: userAgent,
        }))
      );
      return jsonResponse({ error: "Missing Authorization header" }, 401);
    }

    const supabaseUser = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authErr } = await supabaseUser.auth.getUser();
    if (authErr || !user) {
      await supabaseAdmin.from("media_access_logs").insert(
        requestedPaths.map((fp) => ({
          viewer_user_id: null,
          viewer_role: "anonymous",
          bucket_name: bucketName,
          file_path: fp,
          customer_id: customerId,
          status: "denied",
          ip_address: ipAddress,
          user_agent: userAgent,
        }))
      );
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const { data: adminProfile } = await supabaseAdmin
      .from("admin_profiles")
      .select("id, role, is_active")
      .eq("user_id", user.id)
      .maybeSingle();

    const isStaff = Boolean(adminProfile && adminProfile.is_active !== false);
    const viewerRole = isStaff ? String(adminProfile?.role || "staff") : "client";

    let crmCustomerId: string | null = null;
    if (!isStaff) {
      const userEmail = (user.email || "").trim();
      const crmQuery = supabaseAdmin.from("customers").select("id");
      const { data: crmRow } = await (userEmail
        ? crmQuery.or(`auth_user_id.eq.${user.id},email.ilike.${userEmail}`)
        : crmQuery.eq("auth_user_id", user.id))
        .limit(1)
        .maybeSingle();
      crmCustomerId = crmRow?.id ? String(crmRow.id) : null;
    }

    const results: Record<string, string> = {};
    const logRows: Array<Record<string, unknown>> = [];
    let anyDenied = false;

    for (const fp of requestedPaths) {
      let allowed = isSafeStoragePath(fp) && isStaff;
      if (isSafeStoragePath(fp) && !allowed) {
        const customerMatches = !customerId || customerId === user.id || (crmCustomerId && customerId === crmCustomerId);
        if (customerMatches) {
          allowed = await isClientAuthorizedForPath(supabaseAdmin, user.id, crmCustomerId, fp);
        }
      }

      if (!allowed) {
        anyDenied = true;
        logRows.push({
          viewer_user_id: user.id,
          viewer_role: viewerRole,
          bucket_name: bucketName,
          file_path: fp,
          customer_id: customerId,
          status: "denied",
          ip_address: ipAddress,
          user_agent: userAgent,
        });
        continue;
      }

      const { data: signedData, error: signErr } = await supabaseAdmin.storage
        .from(bucketName)
        .createSignedUrl(fp, SIGNED_URL_EXPIRES_SECONDS);

      if (signErr || !signedData?.signedUrl) {
        logRows.push({
          viewer_user_id: user.id,
          viewer_role: viewerRole,
          bucket_name: bucketName,
          file_path: fp,
          customer_id: customerId,
          status: "denied",
          ip_address: ipAddress,
          user_agent: userAgent,
        });
        continue;
      }

      results[fp] = signedData.signedUrl;
      logRows.push({
        viewer_user_id: user.id,
        viewer_role: viewerRole,
        bucket_name: bucketName,
        file_path: fp,
        customer_id: customerId,
        status: "granted",
        ip_address: ipAddress,
        user_agent: userAgent,
      });
    }

    if (logRows.length > 0) {
      await supabaseAdmin.from("media_access_logs").insert(logRows);
    }

    if (singlePath) {
      const signedUrl = results[singlePath];
      if (!signedUrl) {
        return jsonResponse({ error: anyDenied ? "Forbidden" : "Could not generate signed URL" }, anyDenied ? 403 : 404);
      }
      return jsonResponse({ signedUrl, expiresIn: SIGNED_URL_EXPIRES_SECONDS });
    }

    if (anyDenied && Object.keys(results).length === 0) {
      return jsonResponse({ error: "Forbidden" }, 403);
    }

    return jsonResponse({ signedUrls: results, expiresIn: SIGNED_URL_EXPIRES_SECONDS });
  } catch (err) {
    return jsonResponse({ error: (err as Error)?.message || "Failed to generate signed media URL" }, 500);
  }
});
