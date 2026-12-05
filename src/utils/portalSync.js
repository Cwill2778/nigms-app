import { supabase } from '../lib/supabase';

/**
 * Resolves a valid `customer_profiles.id` for a CRM customer, creating the
 * `customer_profiles` row if `auth_user_id` exists in `auth.users` but is
 * missing from `customer_profiles`. Returns `null` if no auth account exists.
 */
export async function resolvePortalProfileId(customerRow) {
  if (!customerRow) return null;

  if (customerRow.auth_user_id) {
    const { data: existingById } = await supabase
      .from('customer_profiles')
      .select('id')
      .eq('id', customerRow.auth_user_id)
      .maybeSingle();
    if (existingById?.id) return existingById.id;

    const { data: created, error } = await supabase
      .from('customer_profiles')
      .upsert({
        id: customerRow.auth_user_id,
        first_name: customerRow.first_name || 'New',
        last_name: customerRow.last_name || 'Client',
        email: customerRow.email || `${customerRow.auth_user_id}@no-email.local`,
        phone: customerRow.phone || null,
        account_number: customerRow.account_number || null,
        role: 'client',
      }, { onConflict: 'id' })
      .select('id')
      .maybeSingle();

    if (!error && created?.id) return created.id;
  }

  if (customerRow.email) {
    const { data: byEmail } = await supabase
      .from('customer_profiles')
      .select('id')
      .ilike('email', customerRow.email.trim())
      .maybeSingle();
    if (byEmail?.id) return byEmail.id;
  }

  return null;
}
