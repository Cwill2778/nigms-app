import { getEasternDateISO } from './date';

/**
 * Returns true if the stored email is a synthetic placeholder generated when
 * a client does not have a real email on file.
 */
export function isSyntheticEmail(email) {
  if (!email || typeof email !== 'string') return true;
  const trimmed = email.trim().toLowerCase();
  if (!trimmed || trimmed === 'not provided') return true;
  return (
    trimmed.endsWith('@no-email.local') ||
    trimmed.endsWith('@lead.local') ||
    /^pending-[a-z0-9-]+@/i.test(trimmed)
  );
}

/**
 * Returns a clean email string or null if missing/synthetic.
 */
export function getRealEmail(email) {
  return isSyntheticEmail(email) ? null : email.trim();
}

/**
 * Returns a display string for emails, substituting 'No email on file' for
 * synthetic placeholder addresses.
 */
export function formatDisplayEmail(email, fallback = 'No email on file') {
  return isSyntheticEmail(email) ? fallback : email.trim();
}

/**
 * Fixes singular/plural hour grammar ("1 hr" instead of "1 hrs").
 */
export function formatHours(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0 hrs';
  const rounded = Number(n.toFixed(2));
  return `${rounded} ${Math.abs(rounded) === 1 ? 'hr' : 'hrs'}`;
}

/**
 * Converts snake_case / lowercase enum keys into Title Case ("in_progress" -> "In Progress").
 */
export function formatTitleCase(str) {
  if (!str) return '';
  return String(str)
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Normalizes US phone spacing like "(706)237-8184" -> "(706) 237-8184".
 */
export function normalizePhoneSpacing(text) {
  if (!text || typeof text !== 'string') return text || '';
  return text.replace(/\((\d{3})\)\s*(\d{3}-\d{4})/g, '($1) $2');
}

/**
 * Determines whether an invoice is truly overdue:
 * - Only applies to unpaid 'sent' invoices with a due_date before today (Eastern).
 * - Never marks "Due upon receipt" (or same-day issued) invoices overdue on the
 *   same calendar day they are issued.
 */
export function isInvoiceOverdue(inv, todayIsoOverride = null) {
  if (!inv || inv.status !== 'sent' || !inv.due_date) return false;
  const todayIso = todayIsoOverride || getEasternDateISO();
  const dueDate = String(inv.due_date).slice(0, 10);
  const issueDate = inv.issue_date ? String(inv.issue_date).slice(0, 10) : null;

  // Never mark overdue on the calendar day it was issued (including "Due upon receipt")
  if (issueDate && issueDate >= todayIso) return false;

  return dueDate < todayIso;
}

/**
 * Identifies test/sandbox customer records so revenue KPIs can exclude them.
 */
export function isTestCustomer(customer) {
  if (!customer) return false;
  if (customer.is_test === true) return true;

  const email = (customer.email || '').trim().toLowerCase();
  if (
    email &&
    !isSyntheticEmail(email) &&
    (email.includes('+test@') ||
      /^test([._+-]|$)/i.test(email) ||
      email.includes('@test.') ||
      email.endsWith('@example.com') ||
      email.endsWith('@mailinator.com') ||
      email.endsWith('@yopmail.com'))
  ) {
    return true;
  }

  const fullName = `${customer.first_name || ''} ${customer.last_name || ''}`.trim().toLowerCase();
  if (/^test(\s|$)/i.test(fullName) || /\btest\s+account\b/i.test(fullName) || fullName === 'demo client') {
    return true;
  }

  return false;
}
