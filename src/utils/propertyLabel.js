export function formatPropertyAddress(prop) {
  if (!prop) return '';
  const street = (prop.address_line_1 || prop.address_line1 || '').trim();
  const unit = (prop.unit_label || '').trim();
  if (street && unit) return `${street} • ${unit}`;
  return street || unit || 'Property';
}

export function formatPropertyOption(prop, includeCityOrZone = false) {
  const base = formatPropertyAddress(prop);
  if (!base) return '';
  const codePrefix = prop?.property_code ? `[${prop.property_code}] ` : '';
  if (!includeCityOrZone) return `${codePrefix}${base}`;
  const extra = prop.city || prop.zone || '';
  return extra ? `${codePrefix}${base}, ${extra}` : `${codePrefix}${base}`;
}

export function isMultiUnitProperty(prop) {
  return prop?.property_type === 'multi_unit' || Boolean((prop?.unit_label || '').trim());
}
