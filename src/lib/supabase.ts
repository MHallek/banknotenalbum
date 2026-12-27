import { createClient } from '@supabase/supabase-js';

const url = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const key = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();

function validProjectUrl(value: string) {
  try {
    const candidate = new URL(value);
    return candidate.protocol === 'https:' && candidate.pathname === '/' && !candidate.search && !candidate.hash
      && !candidate.username && !candidate.password;
  } catch { return false; }
}

export const supabase = validProjectUrl(url) && /^sb_publishable_[A-Za-z0-9_-]+$/.test(key)
  ? createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
    })
  : null;
