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
