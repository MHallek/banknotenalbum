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
// Use a per-document SDK channel but the same tab-local storage on reload.
// The SDK otherwise broadcasts sessions to every tab with the same storageKey.
const documentKey = tabKey ? `${tabKey}:${crypto.randomUUID()}` : '';
const memory = new Map<string, string>();
function localKey(name: string) { return name.startsWith(documentKey) ? tabKey + name.slice(documentKey.length) : name; }
const tabStorage = {
  getItem(name: string) { const key = localKey(name); try { return sessionStorage.getItem(key) ?? memory.get(key) ?? null; } catch { return memory.get(key) ?? null; } },
  setItem(name: string, value: string) { const key = localKey(name); memory.set(key, value); try { sessionStorage.setItem(key, value); } catch { /* blocked */ } },
  removeItem(name: string) { const key = localKey(name); memory.delete(key); try { sessionStorage.removeItem(key); } catch { /* blocked */ } },
};
export function forgetTabSession() {
  if (documentKey) for (const suffix of ['', '-user', '-code-verifier']) tabStorage.removeItem(documentKey + suffix);
}
export const supabase = validProjectUrl(url) && /^sb_publishable_[A-Za-z0-9_-]+$/.test(key)
  ? createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce',
        storage: tabStorage, storageKey: documentKey },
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
