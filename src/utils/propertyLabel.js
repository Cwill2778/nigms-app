const UPPERCASE_ADDRESS_TOKENS = new Set([
  'NE', 'NW', 'SE', 'SW', 'N', 'S', 'E', 'W',
  'PO', 'GA', 'AL', 'TN', 'NC', 'SC', 'FL', 'US',
]);

const LOWERCASE_CONNECTORS = new Set(['of', 'the', 'and', 'at', 'in', 'on']);

function formatAddressToken(token, idx) {
  if (!token) return token;
  if (/^#/.test(token)) return token.toUpperCase();
  if (/^\d+[a-z]+$/i.test(token)) {
    // Ordinals like 1st, 2nd, 3rd, 4th stay lowercase suffix; unit codes like 2b -> 2B
    if (/^\d+(st|nd|rd|th)$/i.test(token)) return token.toLowerCase();
    return token.toUpperCase();
  }

  const cleanUpper = token.replace(/[.,]/g, '').toUpperCase();
  if (UPPERCASE_ADDRESS_TOKENS.has(cleanUpper)) {
    return token.toUpperCase();
  }

  // Preserve intentional mixed case (e.g., McDonald, O'Brien)
  const letters = token.replace(/[^a-zA-Z]/g, '');
  if (letters.length > 1 && letters !== letters.toLowerCase() && letters !== letters.toUpperCase()) {
    return token;
  }

  const lower = token.toLowerCase();
  if (idx > 0 && LOWERCASE_CONNECTORS.has(lower)) {
    return lower;
  }

  // Handle hyphenated or apostrophe tokens (e.g., o'brien, north-west)
  return lower.replace(/(^|[-'/])([a-z])/g, (_, sep, ch) => `${sep}${ch.toUpperCase()}`);
}

export function normalizeTitleCase(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  return raw
    .split(/\s+/)
    .map((word, idx) => formatAddressToken(word, idx))
    .join(' ');
}

export function formatPropertyAddress(prop) {
  if (!prop) return '';
  const street = normalizeTitleCase(prop.address_line_1 || prop.address_line1 || '');
  const unit = normalizeTitleCase(prop.unit_label || '');
  if (street && unit) return `${street} • ${unit}`;
  return street || unit || 'Property';
}

export function formatPropertyCityStateZip(prop) {
  if (!prop) return '';
  const city = normalizeTitleCase(prop.city || 'Rome');
  const state = String(prop.state || 'GA').trim().toUpperCase() || 'GA';
  const zip = String(prop.zip || prop.zip_code || '').trim();
  return `${city}, ${state}${zip ? ` ${zip}` : ''}`;
}

export function formatPropertyOption(prop, includeCityOrZone = false) {
  const base = formatPropertyAddress(prop);
  if (!base) return '';
  const codePrefix = prop?.property_code ? `[${prop.property_code}] ` : '';
  if (!includeCityOrZone) return `${codePrefix}${base}`;
  const extra = normalizeTitleCase(prop.city || prop.zone || '');
  return extra ? `${codePrefix}${base}, ${extra}` : `${codePrefix}${base}`;
}

export function isMultiUnitProperty(prop) {
  return prop?.property_type === 'multi_unit' || Boolean((prop?.unit_label || '').trim());
}
