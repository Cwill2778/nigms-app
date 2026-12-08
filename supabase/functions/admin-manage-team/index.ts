import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALLOWED_ROLES = new Set(["admin", "owner", "super_admin", "dispatcher", "technician", "worker"]);
const ADMIN_ROLES = new Set(["admin", "owner", "super_admin"]);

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

async function countActiveAdmins(supabaseAdmin: ReturnType<typeof createClient>): Promise<number> {
  const { data } = await supabaseAdmin
    .from("admin_profiles")
    .select("id, role, is_active");
  return (data || []).filter(
    (row) => row.is_active !== false && ADMIN_ROLES.has((row.role || "").toLowerCase())
  ).length;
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
      .select("id, user_id, role, is_active")
      .eq("user_id", user.id)
      .maybeSingle();

    if (
      !callerProfile ||
      callerProfile.is_active === false ||
      !ADMIN_ROLES.has((callerProfile.role || "").toLowerCase())
    ) {
      return jsonResponse({ error: "Forbidden: active admin role required to manage team members" }, 403);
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
        is_active: true,
        revoked_at: null,
        revoked_by: null,
        updated_at: new Date().toISOString(),
      };
      if (phone) upsertPayload.phone = phone;

      let { data: member, error: upsertErr } = await supabaseAdmin
        .from("admin_profiles")
        .upsert(upsertPayload, { onConflict: "user_id" })
        .select("*")
        .single();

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

    if (action === "revoke_member") {
      const targetUserId = String(payload?.target_user_id || "").trim();
      if (!targetUserId) {
        return jsonResponse({ error: "target_user_id is required." }, 400);
      }
      if (targetUserId === user.id) {
        return jsonResponse({ error: "You cannot revoke your own active admin account." }, 400);
      }

      const { data: targetProfile } = await supabaseAdmin
        .from("admin_profiles")
        .select("id, user_id, role, is_active")
        .eq("user_id", targetUserId)
        .maybeSingle();

      if (!targetProfile) {
        return jsonResponse({ error: "Team member not found." }, 404);
      }

      if (
        targetProfile.is_active !== false &&
        ADMIN_ROLES.has((targetProfile.role || "").toLowerCase())
      ) {
        const activeAdminCount = await countActiveAdmins(supabaseAdmin);
        if (activeAdminCount <= 1) {
          return jsonResponse({ error: "Cannot revoke the last remaining active admin." }, 400);
        }
      }

      const { data: updated, error: revErr } = await supabaseAdmin
        .from("admin_profiles")
        .update({
          is_active: false,
          revoked_at: new Date().toISOString(),
          revoked_by: user.id,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", targetUserId)
        .select("*")
        .single();

      if (revErr) {
        return jsonResponse({ error: `Failed to revoke access: ${revErr.message}` }, 500);
      }

      try {
        await supabaseAdmin.auth.admin.signOut(targetUserId, "global");
      } catch (signOutErr) {
        console.warn("auth.admin.signOut fallback:", signOutErr);
      }

      return jsonResponse({ ok: true, member: updated });
    }

    if (action === "restore_member") {
      const targetUserId = String(payload?.target_user_id || "").trim();
      if (!targetUserId) {
        return jsonResponse({ error: "target_user_id is required." }, 400);
      }

      const { data: updated, error: restErr } = await supabaseAdmin
        .from("admin_profiles")
        .update({
          is_active: true,
          revoked_at: null,
          revoked_by: null,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", targetUserId)
        .select("*")
        .single();

      if (restErr) {
        return jsonResponse({ error: `Failed to restore access: ${restErr.message}` }, 500);
      }

      return jsonResponse({ ok: true, member: updated });
    }

    if (action === "update_role") {
      const targetUserId = String(payload?.target_user_id || "").trim();
      const nextRole = String(payload?.role || "").trim().toLowerCase();
      if (!targetUserId || !ALLOWED_ROLES.has(nextRole)) {
        return jsonResponse({ error: "Valid target_user_id and role are required." }, 400);
      }
      if (targetUserId === user.id && !ADMIN_ROLES.has(nextRole)) {
        return jsonResponse({ error: "You cannot demote your own active admin role." }, 400);
      }

      const { data: targetProfile } = await supabaseAdmin
        .from("admin_profiles")
        .select("id, user_id, role, is_active")
        .eq("user_id", targetUserId)
        .maybeSingle();

      if (!targetProfile) {
        return jsonResponse({ error: "Team member not found." }, 404);
      }

      if (
        ADMIN_ROLES.has((targetProfile.role || "").toLowerCase()) &&
        !ADMIN_ROLES.has(nextRole) &&
        targetProfile.is_active !== false
      ) {
        const activeAdminCount = await countActiveAdmins(supabaseAdmin);
        if (activeAdminCount <= 1) {
          return jsonResponse({ error: "Cannot demote the last remaining active admin." }, 400);
        }
      }

      const { data: updated, error: roleErr } = await supabaseAdmin
        .from("admin_profiles")
        .update({
          role: nextRole,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", targetUserId)
        .select("*")
        .single();

      if (roleErr) {
        return jsonResponse({ error: `Failed to update role: ${roleErr.message}` }, 500);
      }

      try {
        const { data: existingAuth } = await supabaseAdmin.auth.admin.getUserById(targetUserId);
        if (existingAuth?.user) {
          await supabaseAdmin.auth.admin.updateUserById(targetUserId, {
            user_metadata: {
              ...(existingAuth.user.user_metadata || {}),
              role: nextRole,
              is_staff: true,
            },
          });
        }
      } catch (metaErr) {
        console.warn("updateUserById metadata sync warning:", metaErr);
      }

      return jsonResponse({ ok: true, member: updated });
    }

    if (action === "update_member") {
      const targetUserId = String(payload?.target_user_id || "").trim();
      if (!targetUserId) {
        return jsonResponse({ error: "target_user_id is required." }, 400);
      }

      const { data: targetProfile } = await supabaseAdmin
        .from("admin_profiles")
        .select("*")
        .eq("user_id", targetUserId)
        .maybeSingle();

      if (!targetProfile) {
        return jsonResponse({ error: "Team member not found." }, 404);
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
        return jsonResponse({ error: "Full name (or first name) is required." }, 400);
      }
      const fullName = [firstName, lastName].filter(Boolean).join(" ").trim();

      const newEmail = String(payload?.email || targetProfile.email || "").trim().toLowerCase();
      if (!newEmail || !newEmail.includes("@")) {
        return jsonResponse({ error: "A valid email address is required." }, 400);
      }

      const requestedRole = String(payload?.role || targetProfile.role || "technician").trim().toLowerCase();
      const nextRole = ALLOWED_ROLES.has(requestedRole) ? requestedRole : (targetProfile.role || "technician");

      const currentIsAdmin = ADMIN_ROLES.has((targetProfile.role || "").toLowerCase());
      const nextIsAdmin = ADMIN_ROLES.has(nextRole);

      if (targetUserId === user.id && !nextIsAdmin) {
        return jsonResponse({ error: "You cannot demote your own active admin account." }, 400);
      }

      if (currentIsAdmin && !nextIsAdmin && targetProfile.is_active !== false) {
        const activeAdminCount = await countActiveAdmins(supabaseAdmin);
        if (activeAdminCount <= 1) {
          return jsonResponse({ error: "Cannot demote the last remaining active admin account." }, 400);
        }
      }

      const phone = payload?.phone !== undefined ? (String(payload.phone || "").trim() || null) : targetProfile.phone;
      const employeeId = payload?.employee_id !== undefined
        ? (String(payload.employee_id || "").trim() || targetProfile.employee_id)
        : targetProfile.employee_id;

      const emailChanged = newEmail !== String(targetProfile.email || "").trim().toLowerCase();
      if (emailChanged) {
        const conflictUser = await findAuthUserByEmail(supabaseAdmin, newEmail);
        if (conflictUser && conflictUser.id !== targetUserId) {
          return jsonResponse({ error: "That email address is already registered to another user." }, 409);
        }
      }

      const { data: existingAuth } = await supabaseAdmin.auth.admin.getUserById(targetUserId);
      const authUpdatePayload: Record<string, unknown> = {
        user_metadata: {
          ...(existingAuth?.user?.user_metadata || {}),
          full_name: fullName,
          first_name: firstName,
          last_name: lastName,
          phone,
          role: nextRole,
          is_staff: true,
        },
      };
      if (emailChanged) {
        authUpdatePayload.email = newEmail;
        authUpdatePayload.email_confirm = true;
      }

      const { error: authUpdateErr } = await supabaseAdmin.auth.admin.updateUserById(
        targetUserId,
        authUpdatePayload
      );
      if (authUpdateErr) {
        const msg = authUpdateErr.message?.toLowerCase().includes("already")
          ? "That email address is already registered to another user."
          : authUpdateErr.message || "Failed to sync Auth profile.";
        return jsonResponse({ error: msg }, 400);
      }

      const dbUpdate: Record<string, unknown> = {
        first_name: firstName,
        last_name: lastName,
        email: newEmail,
        role: nextRole,
        employee_id: employeeId,
        phone,
        updated_at: new Date().toISOString(),
      };
      if (payload?.skills !== undefined) dbUpdate.skills = String(payload.skills || "").trim();
      if (payload?.availability !== undefined) dbUpdate.availability = String(payload.availability || "").trim();

      let { data: updated, error: dbErr } = await supabaseAdmin
        .from("admin_profiles")
        .update(dbUpdate)
        .eq("user_id", targetUserId)
        .select("*")
        .single();

      if (dbErr && dbErr.message?.includes("phone")) {
        delete dbUpdate.phone;
        const retry = await supabaseAdmin
          .from("admin_profiles")
          .update(dbUpdate)
          .eq("user_id", targetUserId)
          .select("*")
          .single();
        updated = retry.data;
        dbErr = retry.error;
      }

      if (dbErr) {
        return jsonResponse({ error: `Failed to update profile: ${dbErr.message}` }, 500);
      }

      return jsonResponse({ ok: true, member: updated });
    }

    return jsonResponse({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    console.error("admin-manage-team error:", err);
    return jsonResponse({ error: err instanceof Error ? err.message : "Internal server error" }, 500);
  }
});
