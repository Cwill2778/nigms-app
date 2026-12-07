import { getEasternDateISO } from './date';

export const STANDARD_HOURLY_RATE = 100;

/**
 * Resolves a customer's effective hourly labor rate.
 * Percentage tier discounts do NOT stack on top of a grandfathered rate.
 */
export function getEffectiveHourlyRate(
  customer,
  standardRate = STANDARD_HOURLY_RATE,
  todayIso = getEasternDateISO()
) {
  const hasCustomRate =
    customer?.is_grandfathered === true &&
    customer?.custom_hourly_rate !== null &&
    customer?.custom_hourly_rate !== undefined &&
    customer?.custom_hourly_rate !== '';

  if (!hasCustomRate) {
    return { rate: standardRate, isGrandfathered: false };
  }

  const until = customer?.grandfathered_until
    ? String(customer.grandfathered_until).slice(0, 10)
    : null;

  if (until && until < todayIso) {
    return { rate: standardRate, isGrandfathered: false };
  }

  const numericRate = Number(customer.custom_hourly_rate);
  if (!Number.isFinite(numericRate) || numericRate < 0) {
    return { rate: standardRate, isGrandfathered: false };
  }

  return { rate: numericRate, isGrandfathered: true };
}
