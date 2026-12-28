import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Link, useNavigate } from 'react-router-dom';
import { accountCall, appBase, passwordHint, passwordOkay } from '../lib/account';
import type { Profile as ProfileData } from '../lib/account';
import { supabase } from '../lib/supabase';
import { NewPassword } from './AuthGate';
import { ErrorMessage, Field } from './ui';

export function AccountMenu({ session, profile, leaving, logout }: { session: Session; profile: ProfileData; leaving: boolean; logout: () => void }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const close = () => { if (ref.current) ref.current.open = false; };
  const initials = Array.from(profile.displayName.trim()).slice(0, 2).join('').toLocaleUpperCase('de');
  return <details className="account-menu" ref={ref} onKeyDown={event => {
    if (event.key === 'Escape') { close(); ref.current?.querySelector('summary')?.focus(); }
  }}><summary aria-label="Kontomenü"><span className="account-avatar" aria-hidden="true">{initials}</span><span className="account-menu-name">{profile.displayName}</span></summary>
    <div className="site-menu account-popover"><p className="account-mail" title={session.user.email}>{session.user.email}</p>
      <Link to="/profil" onClick={close}>Profil &amp; Einstellungen</Link>
      {profile.workspace && <Link to="/verwaltung" onClick={close}>Administration</Link>}
      <div className="site-menu-account"><button type="button" disabled={leaving} onClick={() => { close(); logout(); }}>{leaving ? 'Wird abgemeldet …' : 'Abmelden'}</button></div>
    </div></details>;
}

type Mode = 'profile' | 'email' | 'password' | 'delete';
export function Profile({ session, profile, refresh }: { session: Session; profile: ProfileData; refresh: () => void }) {
  const [busy, setBusy] = useState<Mode>();
  const [feedback, setFeedback] = useState<{ mode: Mode; ok: boolean; text: string }>();
  const navigate = useNavigate();
  async function submit(event: FormEvent<HTMLFormElement>, mode: Mode) {
    event.preventDefault();
    if (!supabase || busy) return;
    const source = event.currentTarget;
    const form = new FormData(source);
    setBusy(mode); setFeedback(undefined);
    const report = (ok: boolean, text: string) => setFeedback({ mode, ok, text });
    try {
      if (mode === 'profile') {
        const p_name = String(form.get('name') ?? '').trim();
        const p_theme = String(form.get('theme') ?? 'dark');
        if (!p_name) { report(false, 'Bitte gib einen Anzeigenamen ein.'); return; }
        const { error } = await supabase.rpc('banknote_save_profile', { p_name, p_theme });
        if (error) throw error;
        refresh(); report(true, 'Profil gespeichert.');
      } else if (mode === 'email') {
        const email = String(form.get('new-email') ?? '').trim();
        const { error } = await supabase.auth.updateUser({ email }, { emailRedirectTo: appBase() });
        if (error) throw error;
        report(true, 'Bestätige die Änderung über die Links an deine aktuelle und deine neue Adresse.');
      } else if (mode === 'password') {
        const password = String(form.get('new-password') ?? '');
        const current_password = String(form.get('current') ?? '');
        if (!passwordOkay(password)) { report(false, passwordHint); return; }
        const { error } = await supabase.auth.updateUser({ password, current_password });
        if (error) { report(false, error.status === 429 ? 'Zu viele Versuche. Warte kurz.' : 'Passwort nicht geändert. Prüfe dein aktuelles Passwort und die Regeln.'); return; }
        source.reset(); report(true, 'Passwort geändert.');
      } else {
        if (profile.workspace || form.get('confirm') !== 'LÖSCHEN' || !session.user.email) return;
        const password = String(form.get('current') ?? '');
        const login = await supabase.auth.signInWithPassword({ email: session.user.email, password });
        if (login.error || login.data.user.id !== session.user.id) { report(false, 'Das aktuelle Passwort wurde nicht bestätigt.'); return; }
        const level = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (level.data?.nextLevel === 'aal2' && level.data.currentLevel !== 'aal2') {
          const factors = await supabase.auth.mfa.listFactors();
          const factorId = factors.data?.totp[0]?.id;
          const code = String(form.get('totp') ?? '').trim();
          if (!factorId || !/^\d{6}$/.test(code) || (await supabase.auth.mfa.challengeAndVerify({ factorId, code })).error) {
            report(false, 'Gib zusätzlich den aktuellen Code aus deiner Authenticator-App ein.'); return;
          }
        }
        await accountCall({ action: 'self-delete', confirm: 'LÖSCHEN' });
        await supabase.auth.signOut({ scope: 'local' }); navigate('/anmelden', { replace: true });
      }
    } catch (err) {
      report(false, mode === 'delete' && err instanceof Error && err.message.startsWith('Konto ist gesperrt')
        ? 'Das Konto ist gesperrt. Die endgültige Löschung steht noch aus; bitte kontaktiere die Betreuung.' : 'Nicht abgeschlossen. Prüfe deine Eingaben und versuche es erneut.');
    } finally { setBusy(undefined); }
  }
  function message(mode: Mode) { return feedback?.mode === mode ? (feedback.ok ? <p role="status" className="account-notice">{feedback.text}</p> : <ErrorMessage text={feedback.text} />) : null; }
  return <section className="account-settings" aria-labelledby="profile-title">
    <header className="account-section-title"><p className="account-eyebrow">DEIN KONTO</p><h1 id="profile-title">Profil &amp; Einstellungen</h1></header>
    <div className="account-settings-grid">
      <form className="panel content-panel account-form" onSubmit={e => void submit(e,'profile')}>
        <h2>Persönliche Einstellungen</h2><fieldset disabled={Boolean(busy)}>
          <Field label="Anzeigename"><input name="name" autoComplete="nickname" defaultValue={profile.displayName} maxLength={80} required /></Field>
          <Field label="Darstellung"><select name="theme" defaultValue={profile.theme}><option value="dark">Nachtgalerie</option><option value="contrast">Nachtgalerie · hoher Kontrast</option></select></Field>
          <p className="muted">Sprache: Deutsch</p>{message('profile')}<button className="btn primary">Profil speichern</button>
        </fieldset>
      </form>
      <form className="panel content-panel account-form" key={profile.requestedEmail ?? session.user.email} onSubmit={e => void submit(e,'email')}>
        <h2>E-Mail-Adresse</h2><fieldset disabled={Boolean(busy)}>
          <p className="account-mail">Aktuell: <strong>{session.user.email}</strong></p>
          {profile.requestedEmail && <p className="account-notice">Für dein Konto wurde eine neue Adresse vorgeschlagen. Prüfe sie, bevor du die Änderung anforderst.</p>}
          <Field label="Neue E-Mail-Adresse"><input name="new-email" type="email" autoComplete="email" defaultValue={profile.requestedEmail ?? ''} maxLength={254} required /></Field>
          {message('email')}<button className="btn secondary">Bestätigung anfordern</button>
        </fieldset>
      </form>
      <form className="panel content-panel account-form" onSubmit={e => void submit(e,'password')}>
        <h2>Passwort ändern</h2><fieldset disabled={Boolean(busy)}>
          <Field label="Aktuelles Passwort"><input name="current" type="password" autoComplete="current-password" maxLength={512} required /></Field>
          <NewPassword />{message('password')}<button className="btn secondary">Passwort speichern</button>
        </fieldset>
      </form>
      {!profile.workspace && <details className="panel content-panel account-danger"><summary>Konto unwiderruflich löschen</summary>
        <form className="account-form" onSubmit={e => void submit(e,'delete')}><fieldset disabled={Boolean(busy)}>
          <p>Deine Sammlung, Fotos und gespeicherten Ansichten werden dauerhaft gelöscht. Wenn du sie behalten willst, <Link to="/backup">erstelle vorher ein Backup</Link>.</p>
          <Field label="Aktuelles Passwort"><input name="current" type="password" maxLength={512} autoComplete="current-password" required /></Field>
          <Field label="Authenticator-Code (nur falls eingerichtet)"><input name="totp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} /></Field>
          <Field label="Zur Bestätigung LÖSCHEN eingeben"><input name="confirm" pattern="LÖSCHEN" autoComplete="off" required /></Field>
          {message('delete')}<button className="btn danger">Konto endgültig löschen</button>
        </fieldset></form>
      </details>}
    </div>
  </section>;
}
