import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';

export const DEFAULT_BUSINESS_ADDRESS = '1600 Shorter Ave Ste H, Rome, GA 30165';

/**
 * Fetches the saved business_address from business_settings (id = 'default'),
 * falling back to DEFAULT_BUSINESS_ADDRESS while loading or when empty.
 */
export function useBusinessAddress() {
  const [businessAddress, setBusinessAddress] = useState(DEFAULT_BUSINESS_ADDRESS);

  useEffect(() => {
    let active = true;
    supabase
      .from('business_settings')
      .select('business_address')
      .eq('id', 'default')
      .maybeSingle()
      .then(({ data }) => {
        if (!active) return;
        const addr = data?.business_address?.trim();
        if (addr) setBusinessAddress(addr);
      });
    return () => { active = false; };
  }, []);

  return businessAddress;
}
