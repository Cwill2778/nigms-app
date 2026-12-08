import { supabase } from '../lib/supabase';
import { resolvePortalProfileId } from './portalSync';
import { getEasternDateISO } from './date';
import { formatPropertyAddress } from './propertyLabel';

/**
 * Resolves (or creates if missing for a linked portal account) the
 * `customer_properties.id` matching a CRM `properties` row.
 */
export async function resolvePortalPropertyIdForCrmProperty(customerRow, crmProp) {
  if (!customerRow || !crmProp) return null;
  const portalId = await resolvePortalProfileId(customerRow);
  if (!portalId) return null;

  const street = (crmProp.address_line_1 || crmProp.address_line1 || '').trim();
  const unitLabel = (crmProp.unit_label || '').trim();
  const buildingName = (crmProp.building_name || '').trim();
  if (!street) return null;

  const { data: addrMatches } = await supabase
    .from('customer_properties')
    .select('*')
    .eq('customer_id', portalId)
    .ilike('address_line1', street);

  const match = (addrMatches || []).find(
    (cp) => (cp.unit_label || '').trim().toLowerCase() === unitLabel.toLowerCase()
  );
  if (match?.id) return match.id;

  const label =
    buildingName && unitLabel
      ? `${buildingName} • ${unitLabel}`
      : unitLabel
        ? `${crmProp.zone ? `${crmProp.zone} ` : ''}${unitLabel}`
        : crmProp.zone
          ? `${crmProp.zone} Property`
          : 'Primary';

  const { data: created, error } = await supabase
    .from('customer_properties')
    .insert({
      customer_id: portalId,
      label,
      address_line1: street,
      address_line2: crmProp.address_line_2 || crmProp.address_line2 || null,
      city: crmProp.city || 'Rome',
      state: crmProp.state || 'GA',
      zip: crmProp.zip_code || crmProp.zip || '30161',
      area: crmProp.zone || null,
      notes: null,
      property_type: crmProp.property_type === 'multi_unit' ? 'multi_unit' : 'single_family',
      unit_label: unitLabel || null,
      building_name: buildingName || null,
    })
    .select('id')
    .maybeSingle();

  if (error) {
    console.warn('resolvePortalPropertyIdForCrmProperty insert skipped:', error.message);
    return null;
  }
  return created?.id || null;
}

/**
 * Auto-syncs a saved invoice (with property_id and non-cancelled/void status)
 * to `public.property_records` keyed by `source_invoice_id`.
 */
export async function syncInvoiceToVerifiedHistory({ customer, property, invoice, lineItems = [] }) {
  try {
    if (!invoice?.id || !invoice?.property_id || !customer || !property) return;
    const status = (invoice.status || '').toLowerCase();
    if (status === 'cancelled' || status === 'void') return;

    const portalPropId = await resolvePortalPropertyIdForCrmProperty(customer, property);
    if (!portalPropId) return;

    const summary = (lineItems || [])
      .map((li) => (li?.description || '').trim())
      .filter(Boolean)
      .join('; ');
    const description = summary || `Verified Service — Invoice ${invoice.invoice_number || ''}`.trim();
    const serviceDate = invoice.issue_date || getEasternDateISO();
    const costCents = Math.round((Number(invoice.total_due) || 0) * 100);

    const { data: existing } = await supabase
      .from('property_records')
      .select('id')
      .eq('source_invoice_id', invoice.id)
      .maybeSingle();

    if (existing?.id) {
      await supabase
        .from('property_records')
        .update({
          property_id: portalPropId,
          service_date: serviceDate,
          service_type: 'Verified Service',
          description,
          performed_by: 'Nailed It Team',
          cost: costCents,
          verified: true,
          source_type: 'invoice',
        })
        .eq('id', existing.id);
    } else {
      await supabase.from('property_records').insert({
        property_id: portalPropId,
        service_date: serviceDate,
        service_type: 'Verified Service',
        description,
        performed_by: 'Nailed It Team',
        cost: costCents,
        verified: true,
        source_invoice_id: invoice.id,
        source_type: 'invoice',
      });
    }
  } catch (err) {
    console.warn('syncInvoiceToVerifiedHistory skipped:', err?.message || err);
  }
}

function parseEntryServiceDate(dayDateStr, fallbackWeekEnding) {
  if (!dayDateStr || typeof dayDateStr !== 'string') return fallbackWeekEnding || getEasternDateISO();
  const match = dayDateStr.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (!match) return fallbackWeekEnding || getEasternDateISO();
  const month = String(parseInt(match[1], 10)).padStart(2, '0');
  const day = String(parseInt(match[2], 10)).padStart(2, '0');
  const fallbackYear = (fallbackWeekEnding || getEasternDateISO()).slice(0, 4);
  let year = match[3] || fallbackYear;
  if (year.length === 2) year = `20${year}`;
  return `${year}-${month}-${day}`;
}

function matchPropertyByAddress(entryAddress, properties = []) {
  const addr = (entryAddress || '').trim().toLowerCase();
  if (!addr) return null;
  // Exact formatted match first (handles "120 Maple St • Unit 101" and multi-unit labels)
  const exact = properties.find((p) => formatPropertyAddress(p).toLowerCase() === addr);
  if (exact) return exact;

  // Match street + unit_label both contained, or street-only for single-family
  return (
    properties.find((p) => {
      const street = (p.address_line_1 || p.address_line1 || '').trim().toLowerCase();
      const unit = (p.unit_label || '').trim().toLowerCase();
      if (!street) return false;
      if (unit) return addr.includes(street) && addr.includes(unit);
      return addr === street;
    }) || null
  );
}

/**
 * Auto-syncs matching day entries from a saved/finalized weekly timesheet into
 * `public.property_records` keyed by `source_timesheet_key = <timesheet_id>:<index>`.
 */
export async function syncTimesheetToVerifiedHistory({ customer, properties = [], timesheet }) {
  try {
    if (!timesheet?.id || !customer || !Array.isArray(timesheet.entries)) return;

    for (let idx = 0; idx < timesheet.entries.length; idx++) {
      const row = timesheet.entries[idx];
      const matchedProp = matchPropertyByAddress(row?.address, properties);
      if (!matchedProp) continue;

      const portalPropId = await resolvePortalPropertyIdForCrmProperty(customer, matchedProp);
      if (!portalPropId) continue;

      const sourceKey = `${timesheet.id}:${idx}`;
      const serviceDate = parseEntryServiceDate(row?.dayDate, timesheet.week_ending);
      const details = (row?.details || '').trim() || 'Completed scheduled maintenance & repair';
      const hrsNum = Number(row?.hrs);
      const description =
        Number.isFinite(hrsNum) && hrsNum > 0
          ? `${details} (${hrsNum.toFixed(2)} hrs)`
          : details;

      const { data: existing } = await supabase
        .from('property_records')
        .select('id')
        .eq('source_timesheet_key', sourceKey)
        .maybeSingle();

      if (existing?.id) {
        await supabase
          .from('property_records')
          .update({
            property_id: portalPropId,
            service_date: serviceDate,
            service_type: 'Verified Service',
            description,
            performed_by: timesheet.contractor_name || 'Nailed It Team',
            verified: true,
            source_type: 'timesheet',
          })
          .eq('id', existing.id);
      } else {
        await supabase.from('property_records').insert({
          property_id: portalPropId,
          service_date: serviceDate,
          service_type: 'Verified Service',
          description,
          performed_by: timesheet.contractor_name || 'Nailed It Team',
          cost: null,
          verified: true,
          source_timesheet_key: sourceKey,
          source_type: 'timesheet',
        });
      }
    }
  } catch (err) {
    console.warn('syncTimesheetToVerifiedHistory skipped:', err?.message || err);
  }
}
