import { accountEndpoint, browserApiKey, supabase } from './supabase';

export type Profile = { displayName: string; theme: 'dark' | 'contrast'; language: 'de'; requestedEmail: string | null; workspace?: 'locked' | 'open' };
export type MailLink = 'email' | 'recovery' | 'invite' | 'email_change';
export const passwordHint = 'Mindestens 12 Zeichen, mit Groß- und Kleinbuchstaben, Zahl und Sonderzeichen.';
const special = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~";
export function passwordOkay(value: string) {
  return value.length >= 12 && new TextEncoder().encode(value).length <= 72 && /[A-Z]/.test(value) && /[a-z]/.test(value)
    && /[0-9]/.test(value) && Array.from(value).some(char => special.includes(char));
}
export function appBase() { return new URL('./', document.baseURI).href; }
export function isMailLink(value: string | null): value is MailLink {
  return value === 'email' || value === 'recovery' || value === 'invite' || value === 'email_change';
}
export async function fetchProfile(signal: AbortSignal) {
  if (!supabase) throw new Error('Sitzung oder Konto nicht verfügbar.');
  const { data, error } = await supabase.rpc('banknote_profile').abortSignal(signal);
  if (error || !data) throw error ?? new Error('Sitzung oder Konto nicht verfügbar.');
  return data as Profile;
}
let lastTouch = 0;
export function touchAlbum(force = false) {
  if (!supabase || document.hidden || (!force && Date.now() - lastTouch < 45_000)) return;
  lastTouch = Date.now();
  const promise = supabase.rpc('banknote_touch');
  void Promise.resolve(promise).catch(() => undefined);
}
export class AccountError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export async function accountCall<T>(body: Record<string, unknown>, signal?: AbortSignal, proofToken?: string) {
  const accessToken = proofToken ?? (await supabase?.auth.getSession())?.data.session?.access_token;
  if (!accessToken) throw new AccountError(404, 'Nicht gefunden.');
  const res = await fetch(accountEndpoint, { method: 'POST', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
    headers: { Authorization: `Bearer ${accessToken}`, apikey: browserApiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal });
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new AccountError(res.status, res.status === 404 ? 'Nicht gefunden.' :
    data && typeof data === 'object' && 'message' in data && typeof data.message === 'string' ? data.message : 'Aktion nicht abgeschlossen.');
  touchAlbum();
  return data as T;
}
