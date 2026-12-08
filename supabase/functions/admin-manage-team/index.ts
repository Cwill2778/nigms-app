import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALLOWED_ROLES = new Set(["admin", "dispatcher", "technician", "worker"]);

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function findAuthUserByEmail(
  supabaseAdmin: ReturnType<typeof createClient>,
  targetEmail: string
) {
  const normalized = targetEmail.trim().toLowerCase();
  let page = 1;
  const perPage = 1000;
  while (page <= 10) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    const users = data?.users || [];
    const found = users.find((u) => (u.email || "").trim().toLowerCase() === normalized);
    if (found) return found;
    if (users.length < perPage) break;
    page += 1;
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "Missing authorization header" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const supabaseUser = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authErr } = await supabaseUser.auth.getUser();
    if (authErr || !user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);
    const { data: callerProfile } = await supabaseAdmin
      .from("admin_profiles")
      .select("id, role")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!callerProfile || (callerProfile.role || "").toLowerCase() !== "admin") {
      return jsonResponse({ error: "Forbidden: admin role required to manage team members" }, 403);
    }

    const payload = await req.json();
    const action = payload?.action;

    if (action === "add_member") {
      const rawEmail = String(payload?.email || "").trim().toLowerCase();
      if (!rawEmail || !rawEmail.includes("@")) {
        return jsonResponse({ error: "Valid email address is required." }, 400);
      }

      const rawFullName = String(payload?.full_name || "").trim();
      let firstName = String(payload?.first_name || "").trim();
      let lastName = String(payload?.last_name || "").trim();
      if (!firstName && rawFullName) {
        const parts = rawFullName.split(/\s+/);
        firstName = parts[0] || "";
        lastName = parts.slice(1).join(" ");
      }
      if (!firstName) {
        return jsonResponse({ error: "First name or full name is required." }, 400);
      }
      const fullName = [firstName, lastName].filter(Boolean).join(" ").trim();
      const phone = String(payload?.phone || "").trim() || null;
      const requestedRole = String(payload?.role || "technician").trim().toLowerCase();
      const role = ALLOWED_ROLES.has(requestedRole) ? requestedRole : "technician";
      const employeeId =
        String(payload?.employee_id || "").trim() ||
        `STF-${Math.floor(100000 + Math.random() * 900000)}`;

      const redirectTo = "https://naileditpropertysolutions.com/admin";
      const userMetadata = {
        full_name: fullName,
        first_name: firstName,
        last_name: lastName,
        phone,
        is_staff: true,
        role,
      };

      let targetUser = await findAuthUserByEmail(supabaseAdmin, rawEmail);
      let mode: "existing_user" | "invited_email" | "invite_link_fallback" = "existing_user";
      let inviteLink: string | null = null;

      if (!targetUser) {
        const { data: invitedData, error: inviteErr } = await supabaseAdmin.auth.admin.inviteUserByEmail(
          rawEmail,
          {
            redirectTo,
            data: userMetadata,
          }
        );

        if (!inviteErr && invitedData?.user) {
          targetUser = invitedData.user;
          mode = "invited_email";
        } else {
          // Check if user was created concurrently or already exists, else fall back to generateLink
          targetUser = await findAuthUserByEmail(supabaseAdmin, rawEmail);
          if (targetUser) {
            mode = "existing_user";
          } else {
            const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
              type: "invite",
              email: rawEmail,
              options: {
                redirectTo,
                data: userMetadata,
              },
            });
            if (linkErr || !linkData?.user) {
              return jsonResponse(
                { error: linkErr?.message || inviteErr?.message || "Failed to create staff invite." },
                500
              );
            }
            targetUser = linkData.user;
            inviteLink = linkData.properties?.action_link || null;
            mode = "invite_link_fallback";
          }
        }
      } else {
        // Ensure existing user metadata marks them as staff if not already
        await supabaseAdmin.auth.admin.updateUserById(targetUser.id, {
          user_metadata: {
            ...(targetUser.user_metadata || {}),
            is_staff: true,
            role,
          },
        });
      }

      const upsertPayload: Record<string, unknown> = {
        user_id: targetUser.id,
        email: rawEmail,
        first_name: firstName,
        last_name: lastName,
        employee_id: employeeId,
        role,
        updated_at: new Date().toISOString(),
      };
      if (phone) upsertPayload.phone = phone;

      let { data: member, error: upsertErr } = await supabaseAdmin
        .from("admin_profiles")
        .upsert(upsertPayload, { onConflict: "user_id" })
        .select("*")
        .single();

      // Fallback if phone column has not been migrated yet
      if (upsertErr && phone && upsertErr.message?.includes("phone")) {
        delete upsertPayload.phone;
        const retry = await supabaseAdmin
          .from("admin_profiles")
          .upsert(upsertPayload, { onConflict: "user_id" })
          .select("*")
          .single();
        member = retry.data;
        upsertErr = retry.error;
      }

      if (upsertErr) {
        return jsonResponse({ error: `Failed to save admin_profiles: ${upsertErr.message}` }, 500);
      }

      // Clean up any accidental homeowner customer row created for this staff email
      await supabaseAdmin
        .from("customers")
        .delete()
        .ilike("email", rawEmail)
        .is("stripe_customer_id", null);

      return jsonResponse({
        ok: true,
        mode,
        inviteLink,
        member,
      });
    }

    return jsonResponse({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    console.error("admin-manage-team error:", err);
    return jsonResponse({ error: err instanceof Error ? err.message : "Internal server error" }, 500);
  }
});
