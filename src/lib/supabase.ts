import { createClient } from '@supabase/supabase-js';

const url = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim();
export const browserProject = url;
const key = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();

function validProjectUrl(value: string) {
  try {
    const candidate = new URL(value);
    const local = import.meta.env.DEV && candidate.protocol === 'http:' && ['localhost','127.0.0.1'].includes(candidate.hostname);
    return (candidate.protocol === 'https:' || local) && candidate.pathname === '/' && !candidate.search && !candidate.hash
      && !candidate.username && !candidate.password;
  } catch { return false; }
}

// Standard: only this browser tab. Do not put the refresh token in localStorage.
const memory = new Map<string, string>();
const tabStorage = {
  getItem(name: string) { try { return sessionStorage.getItem(name) ?? memory.get(name) ?? null; } catch { return memory.get(name) ?? null; } },
  setItem(name: string, value: string) { memory.set(name, value); try { sessionStorage.setItem(name, value); } catch { /* blocked */ } },
  removeItem(name: string) { memory.delete(name); try { sessionStorage.removeItem(name); } catch { /* blocked */ } },
};
export const accountEndpoint = `${url.replace(/\/$/, '')}/functions/v1/banknote-account`;
export const browserApiKey = key;
export const albumActivity = 'banknote:api-activity';
export function mailFlowClient() {
  if (!supabase) throw new Error('Supabase ist nicht eingerichtet.');
  return createClient(url, key, { auth: { persistSession: false, detectSessionInUrl: false, autoRefreshToken: false,
    flowType: 'pkce', storageKey: `banknote-mail-${crypto.randomUUID()}` },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) } });
}
const tabKey = validProjectUrl(url) ? `banknote-auth-${new URL(url).host}${new URL(document.baseURI).pathname.replace(/index\.html$/, '')}` : '';
export function forgetTabSession() { if (tabKey) for (const suffix of ['', '-user', '-code-verifier']) tabStorage.removeItem(tabKey+suffix); }
export const supabase = validProjectUrl(url) && /^sb_publishable_[A-Za-z0-9_-]+$/.test(key)
  ? createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce',
        storage: tabStorage, storageKey: tabKey },
      global: { fetch: async (input, init) => {
        const result = await fetch(input, { ...init, cache: 'no-store' });
        const path = new URL(result.url || url).pathname;
        if (result.ok && path.startsWith('/rest/v1/') && !/banknote_(touch|profile)$/.test(path)) {
          setTimeout(() => window.dispatchEvent(new Event(albumActivity)), 0);
        }
        return result;
      } },
    })
  : null;
