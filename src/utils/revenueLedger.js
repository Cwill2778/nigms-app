import { supabase } from '../lib/supabase';
import { getEasternDateISO } from './date';
import { getTierMeta } from './tier';
import { isTestCustomer } from './adminDisplay';

export const EXCLUDE_TEST_STORAGE_KEY = 'nips_admin_exclude_test_accounts';
export const REVENUE_FILTER_EVENT = 'nips-revenue-filter-change';

export function getExcludeTestAccountsPref() {
  try {
    const raw = localStorage.getItem(EXCLUDE_TEST_STORAGE_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

export function setExcludeTestAccountsPref(enabled) {
  try {
    localStorage.setItem(EXCLUDE_TEST_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(REVENUE_FILTER_EVENT, { detail: { excludeTestAccounts: Boolean(enabled) } }));
}

function toEasternDay(isoOrDate) {
  if (!isoOrDate) return '';
  if (typeof isoOrDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) {
    return isoOrDate;
  }
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return '';
  return getEasternDateISO(d);
}

/**
 * Fetches and reconciles MTD & Today revenue from a single canonical ledger
 * shared by BOTH Live Ops (`MTD REVENUE`) and Billing > Invoices & AR (`PAID MTD`).
 *
 * Breakdown buckets (always sum cleanly to `totalMtdCents` with zero double-counting):
 *  - onlinePaidInvoicesCents: Online/Stripe paid invoices & one-time labor packs
 *  - offlinePaymentsCents:    Offline/Check/Cash/CashApp/Zelle/Venmo payments & offline paid invoices
 *  - subscriptionsCents:      Stripe subscription billing invoices MTD (or active non-test MRR when no Stripe invoice rows exist yet)
 */
export async function fetchReconciledRevenue({ excludeTestAccounts = true } = {}) {
  const todayIso = getEasternDateISO();
  const monthPrefix = todayIso.slice(0, 7); // YYYY-MM in America/New_York
  const monthStartIso = `${monthPrefix}-01T00:00:00.000Z`;

  const [custRes, crmInvRes, billInvRes, payRecRes, blockRes] = await Promise.allSettled([
    supabase
      .from('customers')
      .select('id, auth_user_id, first_name, last_name, email, subscription_tier, status, account_number, is_test'),
    supabase
      .from('invoices')
      .select('id, invoice_number, customer_id, status, issue_date, updated_at, created_at, total_due, notes'),
    supabase
      .from('billing_invoices')
      .select('id, customer_id, amount_cents, status, billed_at, stripe_invoice_id, invoice_number, description')
      .eq('status', 'paid')
      .gte('billed_at', monthStartIso),
    supabase
      .from('payment_records')
      .select('*, customers(first_name, last_name, account_number, email, is_test)')
      .eq('status', 'paid')
      .gte('paid_at', monthStartIso)
      .order('paid_at', { ascending: false }),
    supabase
      .from('labor_block_purchases')
      .select('id, customer_id, total_hours, amount_cents, created_at, status')
      .gte('created_at', monthStartIso),
  ]);

  // Graceful fallback if `customers.is_test` migration hasn't been applied yet
  let customers = custRes.status === 'fulfilled' && !custRes.value.error ? custRes.value.data || [] : [];
  if (custRes.status === 'fulfilled' && custRes.value.error) {
    const fallback = await supabase
      .from('customers')
      .select('id, auth_user_id, first_name, last_name, email, subscription_tier, status, account_number');
    customers = fallback.data || [];
  }

  const crmInvoices = crmInvRes.status === 'fulfilled' && !crmInvRes.value.error ? crmInvRes.value.data || [] : [];
  const billingInvoices = billInvRes.status === 'fulfilled' && !billInvRes.value.error ? billInvRes.value.data || [] : [];
  const paymentRecords = payRecRes.status === 'fulfilled' && !payRecRes.value.error ? payRecRes.value.data || [] : [];
  const laborBlocks = blockRes.status === 'fulfilled' && !blockRes.value.error ? blockRes.value.data || [] : [];

  // Map both CRM customer.id and auth_user_id so billing_invoices (which may reference customer_profiles.id == auth_user_id) resolve cleanly
  const customerById = new Map();
  const testIdSet = new Set();
  for (const c of customers) {
    customerById.set(c.id, c);
    if (c.auth_user_id) customerById.set(c.auth_user_id, c);
    if (isTestCustomer(c)) {
      testIdSet.add(c.id);
      if (c.auth_user_id) testIdSet.add(c.auth_user_id);
    }
  }

  const shouldExcludeRow = (customerId, inlineCustomer = null) => {
    if (!excludeTestAccounts) return false;
    if (customerId && testIdSet.has(customerId)) return true;
    if (inlineCustomer && isTestCustomer(inlineCustomer)) return true;
    return false;
  };

  let onlinePaidInvoicesCents = 0;
  let offlinePaymentsCents = 0;
  let subscriptionsCents = 0;
  let todayOnlineCents = 0;
  let todayOfflineCents = 0;
  let todaySubscriptionsCents = 0;
  let subscriptionsEstimatedFromMrr = false;

  // Tracking keys to eliminate any double counting across payment_records, billing_invoices, and invoices
  const countedInvoiceIds = new Set();
  const countedInvoiceNumbers = new Set();

  // 1. Process canonical payment_records (offline timesheets/invoices + recorded direct payments)
  const filteredPaymentRecords = paymentRecords.filter((pr) => {
    if (shouldExcludeRow(pr.customer_id, pr.customers)) return false;
    const day = toEasternDay(pr.paid_at || pr.created_at);
    return day.startsWith(monthPrefix);
  });

  for (const pr of filteredPaymentRecords) {
    const cents = Math.round(Number(pr.amount_cents) || 0);
    if (cents <= 0) continue;
    const day = toEasternDay(pr.paid_at || pr.created_at);
    const isToday = day === todayIso;
    const isOffline = (pr.payment_source || 'offline').toLowerCase() !== 'stripe';

    if (pr.invoice_id) countedInvoiceIds.add(pr.invoice_id);
    if (pr.reference_label) countedInvoiceNumbers.add(String(pr.reference_label).trim().toUpperCase());

    if (isOffline) {
      offlinePaymentsCents += cents;
      if (isToday) todayOfflineCents += cents;
    } else {
      onlinePaidInvoicesCents += cents;
      if (isToday) todayOnlineCents += cents;
    }
  }

  // 2. Process billing_invoices (Stripe invoices & synced billing ledger rows)
  for (const bi of billingInvoices) {
    if (shouldExcludeRow(bi.customer_id)) continue;
    const day = toEasternDay(bi.billed_at);
    if (!day.startsWith(monthPrefix)) continue;

    // Skip offline shadow entries already counted in payment_records
    const stripeId = String(bi.stripe_invoice_id || '');
    const invNum = String(bi.invoice_number || '').trim().toUpperCase();
    if (stripeId.startsWith('offline-')) {
      const linkedId = stripeId.replace(/^offline-/, '');
      if (countedInvoiceIds.has(linkedId) || (invNum && countedInvoiceNumbers.has(invNum))) {
        continue;
      }
    }
    if (invNum && countedInvoiceNumbers.has(invNum)) continue;

    const cents = Math.round(Number(bi.amount_cents) || 0);
    if (cents <= 0) continue;
    const isToday = day === todayIso;
    if (invNum) countedInvoiceNumbers.add(invNum);

    const descLower = `${bi.description || ''} ${bi.invoice_number || ''}`.toLowerCase();
    const isSub =
      !stripeId.startsWith('offline-') &&
      (descLower.includes('subscription') ||
        descLower.includes('maintenance plan') ||
        descLower.includes('core plan') ||
        descLower.includes('advanced plan') ||
        descLower.includes('premier plan') ||
        descLower.includes('monthly'));

    if (stripeId.startsWith('offline-')) {
      offlinePaymentsCents += cents;
      if (isToday) todayOfflineCents += cents;
    } else if (isSub) {
      subscriptionsCents += cents;
      if (isToday) todaySubscriptionsCents += cents;
    } else {
      onlinePaidInvoicesCents += cents;
      if (isToday) todayOnlineCents += cents;
    }
  }

  // 3. Process CRM invoices marked status = 'paid' this month (not already counted via payment_records or billing_invoices)
  for (const inv of crmInvoices) {
    if (inv.status !== 'paid') continue;
    if (shouldExcludeRow(inv.customer_id)) continue;
    if (countedInvoiceIds.has(inv.id)) continue;
    const invNum = String(inv.invoice_number || '').trim().toUpperCase();
    if (invNum && countedInvoiceNumbers.has(invNum)) continue;

    const paidDay = toEasternDay(inv.updated_at || inv.issue_date || inv.created_at);
    const issueDay = toEasternDay(inv.issue_date || inv.created_at);
    const effectiveDay = paidDay.startsWith(monthPrefix) ? paidDay : issueDay;
    if (!effectiveDay.startsWith(monthPrefix)) continue;

    const cents = Math.round((Number(inv.total_due) || 0) * 100);
    if (cents <= 0) continue;
    const isToday = effectiveDay === todayIso;

    countedInvoiceIds.add(inv.id);
    if (invNum) countedInvoiceNumbers.add(invNum);

    // CRM invoices marked paid manually default to offline unless explicitly annotated as Stripe
    const isStripe = /stripe|online|card/i.test(inv.notes || '');
    if (isStripe) {
      onlinePaidInvoicesCents += cents;
      if (isToday) todayOnlineCents += cents;
    } else {
      offlinePaymentsCents += cents;
      if (isToday) todayOfflineCents += cents;
    }
  }

  // 4. Subscriptions MRR fallback ONLY when no Stripe subscription billing_invoices have landed this month yet
  if (subscriptionsCents === 0) {
    const activeSubMrrCents = customers.reduce((sum, c) => {
      if (!c.subscription_tier || c.subscription_tier === 'none') return sum;
      if (c.status && c.status !== 'active') return sum;
      if (shouldExcludeRow(c.id, c)) return sum;
      return sum + getTierMeta(c.subscription_tier).priceCents;
    }, 0);
    if (activeSubMrrCents > 0) {
      subscriptionsCents = activeSubMrrCents;
      subscriptionsEstimatedFromMrr = true;
    }
  }

  // 5. MTD Labor Pack hours (respecting excludeTestAccounts)
  const filteredBlocks = laborBlocks.filter((b) => {
    if (shouldExcludeRow(b.customer_id)) return false;
    return toEasternDay(b.created_at).startsWith(monthPrefix);
  });
  const mtdLaborHours = filteredBlocks.reduce((acc, row) => acc + (Number(row.total_hours) || 0), 0);

  const totalMtdCents = onlinePaidInvoicesCents + offlinePaymentsCents + subscriptionsCents;
  const todayTotalCents = todayOnlineCents + todayOfflineCents + todaySubscriptionsCents;

  return {
    totalMtdCents,
    todayTotalCents,
    onlinePaidInvoicesCents,
    offlinePaymentsCents,
    subscriptionsCents,
    subscriptionsEstimatedFromMrr,
    mtdLaborHours,
    filteredPaymentRecords,
    testCustomerCount: Array.from(new Set(customers.filter((c) => isTestCustomer(c)).map((c) => c.id))).length,
    testIdSet,
  };
}
