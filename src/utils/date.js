/**
 * Returns YYYY-MM-DD in America/New_York (Eastern Time) so evening
 * dispatches, invoices, and logs never drift to the next UTC day.
 */
export function getEasternDateISO(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Safely parses date values (including bare YYYY-MM-DD DATE columns) without
 * UTC-midnight off-by-one-day drift in US timezones.
 */
export function parseDateSafe(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const str = String(value).trim();
  if (!str) return null;
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(str) ? `${str}T12:00:00` : str;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Formats a date or YYYY-MM-DD string safely for display in US locale without
 * shifting date-only strings backward by one day in Eastern Time.
 */
export function formatDateSafe(value, options, fallback = '—') {
  const d = parseDateSafe(value);
  if (!d) return fallback;
  return options
    ? d.toLocaleDateString('en-US', options)
    : d.toLocaleDateString('en-US');
}
