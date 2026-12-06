export function normalizeTier(tier) {
  if (!tier) return 'none';
  const t = String(tier).trim().toLowerCase();
  if (t === 'essential') return 'core';
  if (t === 'proactive' || t === 'comprehensive') return 'premier';
  return t || 'none';
}

export const TIER_META = {
  none: { label: 'None', shortLabel: 'No Plan', price: 0, priceCents: 0, annualHours: 0 },
  core: { label: 'Core ($49/mo)', shortLabel: 'Core Tier', price: 49, priceCents: 4900, annualHours: 0 },
  advanced: { label: 'Advanced ($129/mo)', shortLabel: 'Advanced Tier', price: 129, priceCents: 12900, annualHours: 5 },
  premier: { label: 'Premier ($199/mo)', shortLabel: 'Premier Tier', price: 199, priceCents: 19900, annualHours: 8 },
};

export function getTierMeta(tier) {
  const key = normalizeTier(tier);
  return TIER_META[key] || {
    label: String(tier || 'None'),
    shortLabel: String(tier || 'No Plan'),
    price: 0,
    priceCents: 0,
    annualHours: 0,
  };
}
