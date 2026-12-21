import { supabase } from '../lib/supabase';

export const ALLOWED_STAFF_ROLES = new Set([
  'admin',
  'owner',
  'super_admin',
  'dispatcher',
  'technician',
  'worker',
]);

const PORTAL_LOCAL_STORAGE_PREFIXES = [
  'nips_wo_field_',
  'nips_admin_',
  'nips_tech_cfg_',
  'nips_staff_onboarding_',
  'nips_client_onboarding_',
  'nips_property_meta_',
  'nips_authorized_contact_',
  'nips_chat_',
];

const PORTAL_LOCAL_STORAGE_EXACT = new Set([
  'nips_contact_lead_status',
  'nips_notify_prefs',
  'nips_pending_claim_token',
]);

const PORTAL_SESSION_STORAGE_PREFIXES = [
  'nips_admin_',
  'nips_portal_',
];

const PORTAL_SESSION_STORAGE_EXACT = new Set([
  'nips_post_verify_redirect',
]);

/**
 * Clears portal-specific cached state from localStorage and sessionStorage
 * without disturbing site-wide non-auth preferences (cookie notice, PWA dismiss, analytics session).
 */
export function clearPortalStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const toRemove = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (!key) continue;
        if (
          PORTAL_LOCAL_STORAGE_EXACT.has(key) ||
          PORTAL_LOCAL_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))
        ) {
          toRemove.push(key);
        }
      }
      toRemove.forEach((key) => window.localStorage.removeItem(key));
    }
  } catch {
    // Ignore storage access restrictions
  }

  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const toRemove = [];
      for (let i = 0; i < window.sessionStorage.length; i += 1) {
        const key = window.sessionStorage.key(i);
        if (!key) continue;
        if (
          PORTAL_SESSION_STORAGE_EXACT.has(key) ||
          PORTAL_SESSION_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))
        ) {
          toRemove.push(key);
        }
      }
      toRemove.forEach((key) => window.sessionStorage.removeItem(key));
    }
  } catch {
    // Ignore storage access restrictions
  }
}

/**
 * Signs out of Supabase Auth and clears cached portal state.
 */
export async function signOutAndClearPortalState(options) {
  clearPortalStorage();
  try {
    return options
      ? await supabase.auth.signOut(options)
      : await supabase.auth.signOut();
  } catch (err) {
    return { error: err };
  }
}

/**
 * Fail-closed verification that the signed-in user has an active staff row in
 * public.admin_profiles (user_id = user.id AND is_active = true AND valid staff role),
 * cross-checked with public.is_active_staff() RPC when deployed.
 *
 * Always fails closed (isStaff: false) on any error, missing row, or revoked flag.
 */
export async function verifyActiveStaffSession(user) {
  const denied = {
    isStaff: false,
    isRevoked: false,
    needsPasswordSetup: false,
    profile: null,
  };

  if (!user?.id) {
    return denied;
  }

  try {
    const [profileRes, rpcRes] = await Promise.all([
      supabase
        .from('admin_profiles')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle(),
      supabase.rpc('is_active_staff'),
    ]);

    // Fail closed if the admin_profiles lookup errored or returned no row
    if (profileRes.error || !profileRes.data) {
      return denied;
    }

    const profile = profileRes.data;

    // Explicitly block revoked accounts
    if (profile.is_active === false) {
      return {
        isStaff: false,
        isRevoked: true,
        needsPasswordSetup: false,
        profile: null,
      };
    }

    // Explicitly require an active, allowed staff role
    const normalizedRole = String(profile.role || '').trim().toLowerCase();
    if (!ALLOWED_STAFF_ROLES.has(normalizedRole)) {
      return denied;
    }

    // If the DB-level is_active_staff() RPC is available and explicitly returns false, fail closed
    if (!rpcRes.error && rpcRes.data === false) {
      return denied;
    }

    const needsPasswordSetup =
      user?.user_metadata?.needs_password_setup === true && !profile.password_set_at;

    return {
      isStaff: true,
      isRevoked: false,
      needsPasswordSetup,
      profile,
    };
  } catch {
    return denied;
  }
}
