import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALLOWED_ROLES = new Set(["admin", "owner", "super_admin", "dispatcher", "technician", "worker"]);
const ADMIN_ROLES = new Set(["admin", "owner", "super_admin"]);

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getSiteUrl(): string {
  return (Deno.env.get("SITE_URL") || "https://www.naileditpropertysolutions.com").replace(/\/+$/, "");
}

async function sendWelcomeEmailViaResend(params: {
  to: string;
  fullName: string;
  role: string;
  actionLink: string;
}): Promise<{ sent: boolean; error?: string }> {
  const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
  if (!resendApiKey) {
    return { sent: false, error: "RESEND_API_KEY not configured" };
  }

  const safeName = escapeHtml(params.fullName || "Team Member");
  const safeRole = escapeHtml((params.role || "technician").toUpperCase());
  const safeLink = params.actionLink;

  const htmlBody = `
    <div style="background-color:#0A0A0A;color:#F8FAFC;font-family:Arial,Helvetica,sans-serif;padding:32px 16px;">
      <div style="max-width:560px;margin:0 auto;background-color:#111111;border:1px solid rgba(197,160,89,0.35);border-radius:12px;overflow:hidden;">
        <div style="padding:24px 28px;border-bottom:1px solid rgba(255,255,255,0.08);background-color:#141414;">
          <div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#C5A059;font-weight:bold;">
            Nailed It Property Solutions
          </div>
          <h1 style="margin:8px 0 0;font-size:22px;color:#FFFFFF;">
            Welcome to the Team
          </h1>
        </div>
        <div style="padding:28px;">
          <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#E2E8F0;">
            Hi ${safeName},
          </p>
          <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#CBD5E1;">
            You have been added to the <strong style="color:#FFFFFF;">Nailed It Property Solutions</strong> team portal as a
            <span style="display:inline-block;padding:2px 8px;border-radius:4px;background:rgba(197,160,89,0.18);color:#C5A059;font-weight:bold;font-size:12px;letter-spacing:0.5px;">${safeRole}</span>.
          </p>
          <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#CBD5E1;">
            Click the button below to verify your email address and set your password so you can sign in.
          </p>
          <div style="margin:28px 0;text-align:center;">
            <a href="${safeLink}" style="display:inline-block;background-color:#C5A059;color:#0A0A0A;font-weight:bold;font-size:14px;letter-spacing:0.5px;text-transform:uppercase;text-decoration:none;padding:14px 28px;border-radius:8px;">
              Verify Email &amp; Set Password
            </a>
          </div>
          <p style="margin:24px 0 8px;font-size:12px;color:#94A3B8;line-height:1.5;">
            If the button above doesn&rsquo;t work, copy and paste this link into your browser:
          </p>
          <p style="margin:0;font-size:12px;word-break:break-all;color:#C5A059;">
            ${escapeHtml(safeLink)}
          </p>
        </div>
        <div style="padding:16px 28px;border-top:1px solid rgba(255,255,255,0.08);font-size:12px;color:#64748B;">
          Nailed It Property Solutions &bull; Rome &amp; Floyd County, GA
        </div>
      </div>
    </div>
  `;

  try {
    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "Nailed It Property Solutions <noreply@naileditpropertysolutions.com>",
        to: [params.to],
        subject: "Welcome to Nailed It Property Solutions — Verify Email & Set Password",
        html: htmlBody,
      }),
    });

    if (!emailResponse.ok) {
      const errText = await emailResponse.text();
      console.warn("Resend welcome email failed:", emailResponse.status, errText);
      return { sent: false, error: errText };
    }

    return { sent: true };
  } catch (err) {
    console.warn("Resend welcome email exception:", err);
    return { sent: false, error: err instanceof Error ? err.message : "Resend request failed" };
  }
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
  const { supabaseAdmin, email, fullName, role, userMetadata, existingUser, forceResend } = params;
  const redirectTo = `${getSiteUrl()}/set-password`;
  const hasResend = Boolean(Deno.env.get("RESEND_API_KEY"));

  let targetUser = existingUser;
  let mode: "existing_user" | "invited_email" | "invite_link_fallback" = "existing_user";
  let inviteLink: string | null = null;
  let inviteStatus: "pending" | "active" = "active";

  const isExistingConfirmed = Boolean(
    targetUser && (targetUser.email_confirmed_at || targetUser.confirmed_at)
  );

  // Sync metadata if user already exists
  if (targetUser) {
    await supabaseAdmin.auth.admin.updateUserById(targetUser.id, {
      user_metadata: {
        ...(targetUser.user_metadata || {}),
        ...userMetadata,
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

  // Case 2: New user, existing unconfirmed user, or explicit resend_invite
  const linkType: "invite" | "recovery" = isExistingConfirmed ? "recovery" : "invite";
  inviteStatus = isExistingConfirmed ? "active" : "pending";

  if (hasResend) {
    const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
      type: linkType,
      email,
      options: {
        redirectTo,
        data: userMetadata,
      },
    });

    if (linkErr || !linkData?.user) {
      throw new Error(linkErr?.message || "Failed to generate staff invite link.");
    }

    targetUser = linkData.user;
    const actionLink = linkData.properties?.action_link || null;

    if (actionLink) {
      const emailRes = await sendWelcomeEmailViaResend({
        to: email,
        fullName,
        role,
        actionLink,
      });
      if (emailRes.sent) {
        mode = "invited_email";
        inviteLink = null;
      } else {
        mode = "invite_link_fallback";
        inviteLink = actionLink;
      }
    } else {
      mode = "invite_link_fallback";
    }

    return { targetUser, mode, inviteLink, inviteStatus };
  }

  // Fallback when RESEND_API_KEY is not configured: use Supabase built-in inviteUserByEmail
  if (!isExistingConfirmed) {
    const { data: invitedData, error: inviteErr } = await supabaseAdmin.auth.admin.inviteUserByEmail(
      email,
      {
        redirectTo,
        data: userMetadata,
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
  }

  const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
    type: linkType,
    email,
    options: {
      redirectTo,
      data: userMetadata,
    },
  });

  if (linkErr || !linkData?.user) {
    throw new Error(linkErr?.message || "Failed to create staff invite.");
  }

  return {
    targetUser: linkData.user,
    mode: "invite_link_fallback" as const,
    inviteLink: linkData.properties?.action_link || null,
    inviteStatus,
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

      if (upsertErr && (upsertErr.message?.includes("phone") || upsertErr.message?.includes("invite_status") || upsertErr.message?.includes("invited_at"))) {
        if (upsertErr.message?.includes("phone")) delete upsertPayload.phone;
        if (upsertErr.message?.includes("invite_status")) delete upsertPayload.invite_status;
        if (upsertErr.message?.includes("invited_at")) delete upsertPayload.invited_at;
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
