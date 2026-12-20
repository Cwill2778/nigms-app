import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALLOWED_ROLES = new Set(["admin", "owner", "super_admin", "dispatcher", "technician", "worker"]);
const ADMIN_ROLES = new Set(["admin", "owner", "super_admin"]);

function getSiteUrl(): string {
  return (Deno.env.get("SITE_URL") || "https://www.naileditpropertysolutions.com").replace(/\/+$/, "");
}

async function dispatchStaffInvite(params: {
  supabaseAdmin: ReturnType<typeof createClient>;
  email: string;
  fullName: string;
  role: string;
  userMetadata: Record<string, unknown>;
  existingUser: Awaited<ReturnType<typeof findAuthUserByEmail>>;
  forceResend?: boolean;
}) {
  const { supabaseAdmin, email, userMetadata, existingUser, forceResend } = params;
  const redirectTo = `${getSiteUrl()}/set-password`;

  let targetUser = existingUser;
  const isExistingConfirmed = Boolean(
    targetUser && (targetUser.email_confirmed_at || targetUser.confirmed_at)
  );

  const inviteUserMetadata = {
    ...userMetadata,
    needs_password_setup: !isExistingConfirmed,
  };

  // Sync metadata if user already exists
  if (targetUser) {
    await supabaseAdmin.auth.admin.updateUserById(targetUser.id, {
      user_metadata: {
        ...(targetUser.user_metadata || {}),
        ...inviteUserMetadata,
      },
    });
  }

  // Case 1: Existing confirmed user on normal add_member (not a forced resend)
  if (targetUser && isExistingConfirmed && !forceResend) {
    return {
      targetUser,
      mode: "existing_user" as const,
      inviteLink: null,
      inviteStatus: "active" as const,
    };
  }

  // Case 2: New user or existing unconfirmed user -> Supabase Auth invite email
  if (!isExistingConfirmed) {
    const { data: invitedData, error: inviteErr } = await supabaseAdmin.auth.admin.inviteUserByEmail(
      email,
      {
        redirectTo,
        data: inviteUserMetadata,
      }
    );

    if (!inviteErr && invitedData?.user) {
      return {
        targetUser: invitedData.user,
        mode: "invited_email" as const,
        inviteLink: null,
        inviteStatus: "pending" as const,
      };
    }

    console.warn("inviteUserByEmail fallback to generateLink:", inviteErr?.message);

    // Re-check if user already exists (e.g., race or beyond first page) before generateLink
    const lateExisting = await findAuthUserByEmail(supabaseAdmin, email);
    if (lateExisting) {
      await supabaseAdmin.auth.admin.updateUserById(lateExisting.id, {
        user_metadata: {
          ...(lateExisting.user_metadata || {}),
          ...inviteUserMetadata,
        },
      });
      const lateConfirmed = Boolean(lateExisting.email_confirmed_at || lateExisting.confirmed_at);
      if (lateConfirmed && !forceResend) {
        return {
          targetUser: lateExisting,
          mode: "existing_user" as const,
          inviteLink: null,
          inviteStatus: "active" as const,
        };
      }
      const { data: recoveryLink, error: recErr } = await supabaseAdmin.auth.admin.generateLink({
        type: lateConfirmed ? "recovery" : "invite",
        email,
        options: {
          redirectTo,
          ...(lateConfirmed ? {} : { data: inviteUserMetadata }),
        },
      });
      if (!recErr && recoveryLink?.user) {
        return {
          targetUser: recoveryLink.user,
          mode: "invite_link_fallback" as const,
          inviteLink: recoveryLink.properties?.action_link || null,
          inviteStatus: lateConfirmed ? ("active" as const) : ("pending" as const),
        };
      }
    }

    const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
      type: "invite",
      email,
      options: {
        redirectTo,
        data: inviteUserMetadata,
      },
    });

    if (linkErr || !linkData?.user) {
      throw new Error(linkErr?.message || inviteErr?.message || "Failed to create staff invite.");
    }

    return {
      targetUser: linkData.user,
      mode: "invite_link_fallback" as const,
      inviteLink: linkData.properties?.action_link || null,
      inviteStatus: "pending" as const,
    };
  }

  // Case 3: Confirmed existing user with explicit resend_invite -> Supabase Auth recovery email to /set-password
  const { error: resetErr } = await supabaseAdmin.auth.resetPasswordForEmail(email, {
    redirectTo,
  });

  if (!resetErr && targetUser) {
    return {
      targetUser,
      mode: "invited_email" as const,
      inviteLink: null,
      inviteStatus: "active" as const,
    };
  }

  console.warn("resetPasswordForEmail fallback to generateLink:", resetErr?.message);
  const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
    type: "recovery",
    email,
    options: {
      redirectTo,
    },
  });

  if (linkErr || !linkData?.user) {
    throw new Error(linkErr?.message || resetErr?.message || "Failed to generate password setup link.");
  }

  return {
    targetUser: linkData.user,
    mode: "invite_link_fallback" as const,
    inviteLink: linkData.properties?.action_link || null,
    inviteStatus: "active" as const,
  };
}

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

    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
      return jsonResponse({ error: "Server configuration missing Supabase environment variables." }, 500);
    }

    const supabaseUser = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authErr } = await supabaseUser.auth.getUser();
    if (authErr || !user) {
      return jsonResponse({ error: authErr?.message || "Unauthorized: invalid or expired session." }, 401);
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);
    const { data: callerProfile, error: callerErr } = await supabaseAdmin
      .from("admin_profiles")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    if (callerErr) {
      return jsonResponse({ error: `Failed to verify admin profile: ${callerErr.message}` }, 500);
    }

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

      const userMetadata = {
        full_name: fullName,
        first_name: firstName,
        last_name: lastName,
        phone,
        is_staff: true,
        role,
      };

      const existingUser = await findAuthUserByEmail(supabaseAdmin, rawEmail);
      const { targetUser, mode, inviteLink, inviteStatus } = await dispatchStaffInvite({
        supabaseAdmin,
        email: rawEmail,
        fullName,
        role,
        userMetadata,
        existingUser,
        forceResend: false,
      });

      const nowIso = new Date().toISOString();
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
        invite_status: inviteStatus,
        invited_at: inviteStatus === "pending" ? nowIso : null,
        updated_at: nowIso,
      };
      if (phone) upsertPayload.phone = phone;

      let { data: member, error: upsertErr } = await supabaseAdmin
        .from("admin_profiles")
        .upsert(upsertPayload, { onConflict: "user_id" })
        .select("*")
        .single();

      const optionalCols = [
        "phone",
        "invite_status",
        "invited_at",
        "is_active",
        "revoked_at",
        "revoked_by",
        "password_set_at",
        "onboarding_completed_at",
      ];
      let attempts = 0;
      while (upsertErr && attempts < optionalCols.length) {
        const missingCol = optionalCols.find(
          (col) => col in upsertPayload && upsertErr?.message?.includes(col)
        );
        if (!missingCol) break;
        delete upsertPayload[missingCol];
        attempts += 1;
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

    if (action === "resend_invite") {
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

      const targetEmail = String(targetProfile.email || "").trim().toLowerCase();
      if (!targetEmail || !targetEmail.includes("@")) {
        return jsonResponse({ error: "Team member does not have a valid email address." }, 400);
      }

      const fullName = [targetProfile.first_name, targetProfile.last_name].filter(Boolean).join(" ").trim() || "Team Member";
      const role = String(targetProfile.role || "technician").trim().toLowerCase();

      const { data: existingAuth } = await supabaseAdmin.auth.admin.getUserById(targetUserId);
      const { mode, inviteLink, inviteStatus } = await dispatchStaffInvite({
        supabaseAdmin,
        email: targetEmail,
        fullName,
        role,
        userMetadata: {
          full_name: fullName,
          first_name: targetProfile.first_name || fullName,
          last_name: targetProfile.last_name || "",
          phone: targetProfile.phone || null,
          is_staff: true,
          role,
        },
        existingUser: existingAuth?.user || null,
        forceResend: true,
      });

      const nowIso = new Date().toISOString();
      const updateFields: Record<string, unknown> = {
        invite_status: inviteStatus,
        invited_at: nowIso,
        updated_at: nowIso,
      };

      let { data: updated, error: updErr } = await supabaseAdmin
        .from("admin_profiles")
        .update(updateFields)
        .eq("user_id", targetUserId)
        .select("*")
        .single();

      if (updErr && (updErr.message?.includes("invite_status") || updErr.message?.includes("invited_at"))) {
        const retry = await supabaseAdmin
          .from("admin_profiles")
          .update({ updated_at: nowIso })
          .eq("user_id", targetUserId)
          .select("*")
          .single();
        updated = retry.data;
        updErr = retry.error;
      }

      if (updErr) {
        return jsonResponse({ error: `Failed to update invite status: ${updErr.message}` }, 500);
      }

      return jsonResponse({
        ok: true,
        mode,
        inviteLink,
        member: updated,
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
        // Ban in Supabase Auth so existing sessions cannot refresh and revoked staff cannot sign back in
        await supabaseAdmin.auth.admin.updateUserById(targetUserId, {
          ban_duration: "876000h",
        });
      } catch (banErr) {
        console.warn("auth.admin.updateUserById revoke ban warning:", banErr);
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

      try {
        await supabaseAdmin.auth.admin.updateUserById(targetUserId, {
          ban_duration: "none",
        });
      } catch (unbanErr) {
        console.warn("auth.admin.updateUserById restore unban warning:", unbanErr);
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
