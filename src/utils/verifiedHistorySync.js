import { supabase } from '../lib/supabase';
import { resolvePortalProfileId } from './portalSync';
import { getEasternDateISO } from './date';
import { formatPropertyAddress } from './propertyLabel';

/**
 * Resolves (or creates if missing for a linked portal account) the
 * `customer_properties.id` matching a CRM `properties` row.
 */
export async function resolvePortalPropertyIdForCrmProperty(customerRow, crmProp) {
  if (!customerRow || !crmProp) return { portalPropId: null, reason: 'Missing customer or property' };
  const portalId = await resolvePortalProfileId(customerRow);
  if (!portalId) {
    return {
      portalPropId: null,
      reason: 'Client has no linked portal account yet (customer_profiles) — Property History requires a claimed/linked portal account',
    };
  }

  const street = (crmProp.address_line_1 || crmProp.address_line1 || '').trim();
  const unitLabel = (crmProp.unit_label || '').trim();
  const buildingName = (crmProp.building_name || '').trim();
  if (!street) return { portalPropId: null, reason: 'Property has no street address' };

  const { data: addrMatches, error: fetchErr } = await supabase
    .from('customer_properties')
    .select('*')
    .eq('customer_id', portalId)
    .ilike('address_line1', street);

  if (fetchErr) {
    console.error('resolvePortalPropertyIdForCrmProperty fetch error:', fetchErr);
    return { portalPropId: null, reason: fetchErr.message };
  }

  const match = (addrMatches || []).find(
    (cp) => (cp.unit_label || '').trim().toLowerCase() === unitLabel.toLowerCase()
  );
  if (match?.id) return { portalPropId: match.id, reason: null };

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
    console.error('resolvePortalPropertyIdForCrmProperty insert error:', error);
    return { portalPropId: null, reason: error.message };
  }
  return { portalPropId: created?.id || null, reason: created?.id ? null : 'Failed to create portal property' };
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

    const { portalPropId } = await resolvePortalPropertyIdForCrmProperty(customer, property);
    if (!portalPropId) return;

    const summary = (lineItems || [])
      .map((li) => (li?.description || '').trim())
      .filter(Boolean)
      .join('; ');
    const description = summary || `Verified Service — Invoice ${invoice.invoice_number || ''}`.trim();
    const serviceDate = invoice.issue_date || getEasternDateISO();
    const costCents = Math.round((Number(invoice.total_due) || 0) * 100);

    const { error } = await supabase.from('property_records').upsert(
      {
        property_id: portalPropId,
        service_date: serviceDate,
        service_type: 'Verified Service',
        description,
        performed_by: 'Nailed It Team',
        cost: costCents,
        verified: true,
        source_invoice_id: invoice.id,
        source_type: 'invoice',
      },
      { onConflict: 'source_invoice_id' }
    );
    if (error) {
      console.error('syncInvoiceToVerifiedHistory error:', error);
    }
  } catch (err) {
    console.error('syncInvoiceToVerifiedHistory exception:', err);
  }
}

export function parseEntryServiceDate(dayDateStr, fallbackWeekEnding) {
  const fallback = fallbackWeekEnding || getEasternDateISO();
  if (!dayDateStr || typeof dayDateStr !== 'string') return fallback;

  const isoMatch = dayDateStr.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${String(parseInt(m, 10)).padStart(2, '0')}-${String(parseInt(d, 10)).padStart(2, '0')}`;
  }

  const slashMatch = dayDateStr.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (slashMatch) {
    const month = parseInt(slashMatch[1], 10);
    const day = parseInt(slashMatch[2], 10);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const fallbackYear = fallback.slice(0, 4);
      let year = slashMatch[3] || fallbackYear;
      if (year.length === 2) year = `20${year}`;
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const parsed = new Date(dayDateStr);
  if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() >= 2000) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  return fallback;
}

function normalizeAddressString(str) {
  return (str || '')
    .toLowerCase()
    .replace(/[.,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchPropertyForTimesheetEntry(row, properties = []) {
  if (!row) return null;

  // 1. Explicit property_id selected from dropdown
  if (row.property_id) {
    const byId = properties.find((p) => p.id === row.property_id);
    if (byId) return byId;
  }

  // 2. Normalized fuzzy address match
  const rawAddr = (row.address || '').trim();
  if (!rawAddr) return null;

  const streetPartOnly = rawAddr.split(',')[0];
  const normFull = normalizeAddressString(rawAddr);
  const normStreetPart = normalizeAddressString(streetPartOnly);

  const exactFormatted = properties.find(
    (p) => normalizeAddressString(formatPropertyAddress(p)) === normFull
  );
  if (exactFormatted) return exactFormatted;

  return (
    properties.find((p) => {
      const street = normalizeAddressString(p.address_line_1 || p.address_line1 || '');
      const unit = normalizeAddressString(p.unit_label || '');
      if (!street) return false;
      if (unit) {
        return normFull.includes(street) && normFull.includes(unit);
      }
      return (
        normFull === street ||
        normStreetPart === street ||
        normFull.startsWith(`${street} `)
      );
    }) || null
  );
}

/**
 * Auto-syncs matching day entries from a saved/finalized weekly timesheet into
 * `public.property_records` keyed by `source_timesheet_key = <timesheet_id>:<index>`.
 * Returns { syncedCount, skippedCount, reasons, error }.
 */
export async function syncTimesheetToVerifiedHistory({ customer, properties = [], timesheet }) {
  const result = { syncedCount: 0, skippedCount: 0, reasons: [], error: null };
  try {
    if (!timesheet?.id || !customer || !Array.isArray(timesheet.entries)) {
      return result;
    }

    const portalId = await resolvePortalProfileId(customer);
    if (!portalId) {
      result.skippedCount = timesheet.entries.length;
      result.reasons.push(
        'Client has no linked portal account yet (customer_profiles) — Property History requires a claimed/linked portal account.'
      );
      return result;
    }

    const syncedKeys = new Set();

    for (let idx = 0; idx < timesheet.entries.length; idx++) {
      const row = timesheet.entries[idx];
      const hasContent = Boolean((row?.address || '').trim() || (row?.details || '').trim() || Number(row?.hrs) > 0 || row?.property_id);
      if (!hasContent) continue;

      const matchedProp = matchPropertyForTimesheetEntry(row, properties);
      if (!matchedProp) {
        result.skippedCount += 1;
        result.reasons.push(
          `Row ${idx + 1} (${row?.dayDate || 'Entry'}): select a saved property to sync${row?.address ? ` ("${row.address}" did not match)` : ''}`
        );
        continue;
      }

      const { portalPropId, reason } = await resolvePortalPropertyIdForCrmProperty(customer, matchedProp);
      if (!portalPropId) {
        result.skippedCount += 1;
        result.reasons.push(`Row ${idx + 1}: ${reason || 'Could not resolve portal property'}`);
        continue;
      }

      const sourceKey = `${timesheet.id}:${idx}`;
      const serviceDate = parseEntryServiceDate(row?.dayDate, timesheet.week_ending);
      const details = (row?.details || '').trim() || 'Completed scheduled maintenance & repair';
      const hrsNum = Number(row?.hrs);
      const hourlyRate = Number(timesheet?.hourly_rate);
      const computedCostCents =
        Number.isFinite(hrsNum) && hrsNum > 0 && Number.isFinite(hourlyRate) && hourlyRate > 0
          ? Math.round(hrsNum * hourlyRate * 100)
          : null;
      const description =
        Number.isFinite(hrsNum) && hrsNum > 0
          ? `${details} (${hrsNum.toFixed(2)} hrs)`
          : details;

      const recordPayload = {
        property_id: portalPropId,
        service_date: serviceDate,
        service_type: 'Verified Service',
        description,
        performed_by: timesheet.contractor_name || 'Nailed It Team',
        ...(computedCostCents !== null ? { cost: computedCostCents } : {}),
        verified: true,
        source_timesheet_key: sourceKey,
        source_type: 'timesheet',
      };

      const { error: upsertErr } = await supabase
        .from('property_records')
        .upsert(recordPayload, { onConflict: 'source_timesheet_key' });

      if (upsertErr) {
        console.error('syncTimesheetToVerifiedHistory upsert error:', upsertErr);
        result.error = upsertErr.message;
        return result;
      }

      syncedKeys.add(sourceKey);
      result.syncedCount += 1;
    }

    // Remove any stale synced records if rows were deleted/unlinked during an edit
    const { data: existingSynced } = await supabase
      .from('property_records')
      .select('id, source_timesheet_key')
      .like('source_timesheet_key', `${timesheet.id}:%`);

    const staleIds = (existingSynced || [])
      .filter((r) => r.source_timesheet_key && !syncedKeys.has(r.source_timesheet_key))
      .map((r) => r.id);

    if (staleIds.length > 0) {
      await supabase.from('property_records').delete().in('id', staleIds);
    }

    return result;
  } catch (err) {
    console.error('syncTimesheetToVerifiedHistory exception:', err);
    result.error = err?.message || 'Unexpected error syncing timesheet to Property History';
    return result;
  }
}
