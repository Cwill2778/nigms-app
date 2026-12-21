import { supabase } from '../lib/supabase';

const CRM_TIER_DEFAULTS = {
  core: {
    id: 'core',
    name: 'Core Tier',
    price_cents: 4900,
    discount_percent: 5,
    dispatch_fee_waived: false,
    included_labor_hours: 0,
  },
  advanced: {
    id: 'advanced',
    name: 'Advanced Tier',
    price_cents: 12900,
    discount_percent: 12,
    dispatch_fee_waived: false,
    included_labor_hours: 5,
  },
  premier: {
    id: 'premier',
    name: 'Premier Tier',
    price_cents: 19900,
    discount_percent: 25,
    dispatch_fee_waived: true,
    included_labor_hours: 8,
  },
};

/**
 * Resolves the canonical CRM customer record for the currently signed-in client.
 * Mirrors the exact lookup used by Notifications and Admin CRM (auth_user_id -> email -> account_number),
 * invoking the SECURITY DEFINER RPC `resolve_my_portal_customer()` first and falling back cleanly.
 */
export async function resolveCanonicalPortalCustomer(userId, email = '') {
  if (!userId) return null;

  try {
    const { data, error } = await supabase.rpc('resolve_my_portal_customer');
    if (!error && data && typeof data === 'object' && data.id) {
      return data;
    }
  } catch {
    // RPC may not be deployed yet; continue to direct table fallback
  }

  try {
    const { data: byAuth } = await supabase
      .from('customers')
      .select('id, auth_user_id, account_number, first_name, last_name, email, phone, subscription_tier, status, stripe_customer_id, is_grandfathered, custom_hourly_rate')
      .eq('auth_user_id', userId)
      .limit(1)
      .maybeSingle();
    if (byAuth?.id) return byAuth;
  } catch {
    // Continue to email fallback
  }

  const trimmedEmail = (email || '').trim();
  if (trimmedEmail) {
    try {
      const { data: byEmail } = await supabase
        .from('customers')
        .select('id, auth_user_id, account_number, first_name, last_name, email, phone, subscription_tier, status, stripe_customer_id, is_grandfathered, custom_hourly_rate')
        .ilike('email', trimmedEmail)
        .limit(1)
        .maybeSingle();
      if (byEmail?.id) return byEmail;
    } catch {
      // Ignore fallback error
    }
  }

  return null;
}

/**
 * Merges `customer_subscriptions` rows with a CRM-assigned `customers.subscription_tier`
 * so Welcome Hub, Subscriptions, and Billing stay synchronized with Admin CRM.
 */
export function mergeCanonicalSubscriptions(subscriptions = [], crmCustomer = null) {
  const list = Array.isArray(subscriptions) ? [...subscriptions] : [];
  const hasActive = list.some((s) => s.status === 'active' || s.status === 'trialing');
  if (hasActive || !crmCustomer) return list;

  const rawTier = String(crmCustomer.subscription_tier || '').trim().toLowerCase();
  const crmStatus = String(crmCustomer.status || 'active').trim().toLowerCase();
  const tierMeta = CRM_TIER_DEFAULTS[rawTier];

  if (!tierMeta || crmStatus === 'cancelled' || crmStatus === 'canceled' || crmStatus === 'inactive') {
    return list;
  }

  return [
    {
      id: `crm-tier-${crmCustomer.id}`,
      customer_id: crmCustomer.auth_user_id || crmCustomer.id,
      tier_id: tierMeta.id,
      status: 'active',
      stripe_customer_id: crmCustomer.stripe_customer_id || null,
      subscription_tiers: tierMeta,
      _source: 'crm',
    },
    ...list,
  ];
}

/**
 * Extracts numeric property sequence (e.g., `1010-9634-P02` -> 2) for deterministic P01 -> P03 sorting.
 */
function getPropertySeqNumber(prop) {
  if (Number.isFinite(Number(prop?.property_seq)) && Number(prop.property_seq) > 0) {
    return Number(prop.property_seq);
  }
  const code = String(prop?.property_code || '');
  const match = code.match(/-P(\d+)$/i);
  if (match) return parseInt(match[1], 10);
  return Number.MAX_SAFE_INTEGER;
}

export function sortPropertiesAsc(properties = []) {
  if (!Array.isArray(properties)) return [];
  return [...properties].sort((a, b) => {
    const seqA = getPropertySeqNumber(a);
    const seqB = getPropertySeqNumber(b);
    if (seqA !== seqB) return seqA - seqB;

    const codeA = String(a?.property_code || '');
    const codeB = String(b?.property_code || '');
    if (codeA && codeB && codeA !== codeB) {
      return codeA.localeCompare(codeB, undefined, { numeric: true });
    }

    const timeA = a?.created_at ? new Date(a.created_at).getTime() : 0;
    const timeB = b?.created_at ? new Date(b.created_at).getTime() : 0;
    return timeA - timeB;
  });
}

/**
 * Returns current calendar season key for the 4-Season Preventative Care Checklist:
 * Winter (Dec–Feb), Spring (Mar–May), Summer (Jun–Aug), Fall (Sep–Nov).
 */
export function getCurrentCalendarSeason(date = new Date()) {
  const month = date.getMonth(); // 0 = Jan ... 11 = Dec
  if (month === 11 || month === 0 || month === 1) return 'winter';
  if (month >= 2 && month <= 4) return 'spring';
  if (month >= 5 && month <= 7) return 'summer';
  return 'fall';
}

/**
 * Formats US phone numbers cleanly as `(706) 000-0000` for inputs and readouts.
 */
export function formatPhoneNumber(raw) {
  const input = String(raw || '');
  const digitsOnly = input.replace(/\D/g, '');
  if (!digitsOnly) return '';
  const d = digitsOnly.length === 11 && digitsOnly.startsWith('1') ? digitsOnly.slice(1) : digitsOnly.slice(0, 10);
  if (d.length <= 3) return d.length === 3 ? `(${d})` : d;
  if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6, 10)}`;
}

/**
 * Standardizes monthly currency display across Billing & Subscriptions (e.g., `$0/mo`, `$49/mo`, `$129/mo`).
 */
export function formatMonthlyAmount(amountCents = 0) {
  const cents = Number(amountCents || 0);
  const dollars = cents / 100;
  const formatted = Number.isInteger(dollars)
    ? dollars.toLocaleString('en-US')
    : dollars.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `$${formatted}/mo`;
}

/**
 * Determines whether a property represents an owner's primary residence.
 */
export function isPrimaryResidence(prop) {
  if (!prop) return false;
  const label = String(prop.label || '').trim().toLowerCase();
  if (label.includes('rental') || label.includes('investment') || label.includes('tenant') || label.includes('vacant')) {
    return false;
  }
  if (label === 'primary' || label.includes('primary') || label.includes('home') || label.includes('residence')) {
    return true;
  }
  const type = String(prop.property_type || 'residential').toLowerCase();
  return (type === 'residential' || type === 'single_family') && !prop.unit_label;
}

/**
 * Resolves a property's displayed occupancy status without falsely defaulting primary homes to Vacant.
 */
export function resolvePropertyOccupancy(prop, activeTenant = null, localMeta = null) {
  if (activeTenant) {
    const tStatus = String(activeTenant.occupancy_status || 'occupied').toLowerCase();
    if (tStatus === 'turnover') return { key: 'turnover', label: 'Turnover', tone: 'amber' };
    if (tStatus === 'vacant') return { key: 'vacant', label: 'Vacant', tone: 'neutral' };
    return { key: 'tenant_occupied', label: 'Tenant-Occupied', tone: 'emerald' };
  }

  const saved = String(prop?.occupancy_status || localMeta?.occupancy_status || '').trim().toLowerCase();
  if (saved === 'vacant') return { key: 'vacant', label: 'Vacant', tone: 'neutral' };
  if (saved === 'turnover') return { key: 'turnover', label: 'Turnover', tone: 'amber' };
  if (saved === 'tenant_occupied') return { key: 'tenant_occupied', label: 'Tenant-Occupied', tone: 'emerald' };
  if (saved === 'owner_occupied') return { key: 'owner_occupied', label: 'Owner-Occupied', tone: 'emerald' };
  if (saved === 'occupied') return { key: 'occupied', label: 'Occupied', tone: 'emerald' };

  if (isPrimaryResidence(prop)) {
    return { key: 'occupied', label: 'Occupied', tone: 'emerald' };
  }

  return { key: 'vacant', label: 'Vacant', tone: 'neutral' };
}
