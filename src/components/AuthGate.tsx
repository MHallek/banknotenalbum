import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { errorText } from '../lib/db';
import { supabase } from '../lib/supabase';
import { ErrorMessage, Field, Icon, PageTitle } from './ui';

function Login() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true); setError('');
    try {
      const { error: failure } = await supabase.auth.signInWithPassword({
        email: String(form.get('email')).trim(), password: String(form.get('password')),
      });
      if (failure) throw failure;
    } catch (failure) {
      if (failure && typeof failure === 'object' && 'code' in failure && failure.code === 'invalid_credentials') {
        setError('E-Mail-Adresse oder Passwort stimmen nicht.');
      } else setError(errorText(failure));
    } finally { setBusy(false); }
  }
  return <main className="shell-width app-main auth-page">
    <PageTitle kicker="PRIVATE SAMMLUNG" title="Banknotenalbum" description="Melde dich an, um deine Sammlung zu öffnen – am Handy oder am Rechner." />
    <form onSubmit={submit} className="panel content-panel auth-card" aria-label="Am Banknotenalbum anmelden">
      <Field label="E-Mail-Adresse"><input name="email" type="email" autoComplete="username" required disabled={busy} /></Field>
      <Field label="Passwort"><input name="password" type="password" autoComplete="current-password" required disabled={busy} /></Field>
      <ErrorMessage text={error} />
      <button className="btn primary" disabled={busy}><Icon name="album" />{busy ? 'Wird angemeldet …' : 'Album öffnen'}</button>
    </form>
  </main>;
}

export function AuthGate({ children }: { children: (session: Session) => ReactNode }) {
  const [session, setSession] = useState<Session | null>();
  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => subscription.unsubscribe();
  }, []);
  if (!supabase) return <main className="shell-width app-main"><PageTitle kicker="EINRICHTUNG" title="Supabase fehlt" description="Trage die Projekt-URL und den Publishable Key ein und veröffentliche die App erneut. Die README zeigt dir die Schritte." /></main>;
  if (session === undefined) return <main className="shell-width app-main"><p role="status">Anmeldung wird vorbereitet …</p></main>;
  return session ? <>{children(session)}</> : <Login />;
}
