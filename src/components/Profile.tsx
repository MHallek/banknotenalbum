import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Link, useNavigate } from 'react-router-dom';
import { AccountError, accountCall, appBase, passwordHint, passwordOkay, signOutAndClearDevice } from '../lib/account';
import type { Profile as ProfileData } from '../lib/account';
import { mailFlowClient, supabase } from '../lib/supabase';
import { OfflinePanel } from './OfflinePanel';
import { NewPassword } from './AuthGate';
import { ErrorMessage, Field } from './ui';
import { AccountAvatar, AvatarEditor, avatarMetadataKey } from './AccountAvatar';

export function AccountMenu({ profile, avatarValue, leaving, logout }: { profile: ProfileData; avatarValue?: unknown; leaving: boolean; logout: () => void }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const close = () => { if (ref.current) ref.current.open = false; };
  const name = profile.displayName.trim() || 'Mein Konto';
  useEffect(() => {
    function dismiss(event: PointerEvent) {
      const menu = ref.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    }
    document.addEventListener('pointerdown', dismiss, true);
    return () => document.removeEventListener('pointerdown', dismiss, true);
  }, []);
  return <details className="account-menu" ref={ref} onKeyDown={event => {
    if (event.key === 'Escape' && event.currentTarget.open) {
      event.stopPropagation(); close(); event.currentTarget.querySelector('summary')?.focus();
    }
  }}><summary aria-label="Kontomenü" title="Kontomenü"><AccountAvatar name={name} value={avatarValue} /></summary>
    <div className="site-menu account-popover"><p className="account-display-name">{name}</p>
      <Link to="/profil" onClick={close}>Konto</Link>
      {profile.workspace && <Link to="/verwaltung" onClick={close}>Administration</Link>}
      <div className="site-menu-account"><button type="button" disabled={leaving} onClick={() => { close(); logout(); }}>{leaving ? 'Wird abgemeldet …' : 'Abmelden'}</button></div>
    </div></details>;
}

type Mode = 'profile' | 'email' | 'admin-email' | 'password' | 'delete';
export function Profile({ session, profile, refresh, offline }: { session: Session; profile: ProfileData; refresh: () => void; offline: boolean }) {
  const [busy, setBusy] = useState<Mode>();
  const [feedback, setFeedback] = useState<{ mode: Mode; ok: boolean; text: string }>();
  const navigate = useNavigate();
  async function submit(event: FormEvent<HTMLFormElement>, mode: Mode) {
    event.preventDefault();
    if (!supabase || busy || offline) return;
    const source = event.currentTarget;
    const form = new FormData(source);
    setBusy(mode); setFeedback(undefined);
    const report = (ok: boolean, text: string) => setFeedback({ mode, ok, text });
    try {
      if (mode === 'profile') {
        const p_name = String(form.get('name') ?? '').trim();
        const p_theme = 'dark';
        if (!p_name) { report(false, 'Bitte gib einen Anzeigenamen ein.'); return; }
        const { error } = await supabase.rpc('banknote_save_profile', { p_name, p_theme });
        if (error) throw error;
        refresh(); report(true, 'Profil gespeichert.');
      } else if (mode === 'email') {
        const email = String(form.get('new-email') ?? '').trim().toLowerCase();
        const password = String(form.get('email-current') ?? '');
        const field = source.elements.namedItem('email-current');
        if (field instanceof HTMLInputElement) field.value='';
        if (!session.user.email || !password || email===session.user.email.toLowerCase()) {
          report(false, 'Gib dein aktuelles Passwort und eine andere E-Mail-Adresse ein.'); return;
        }
        const verifier = mailFlowClient();
        const login = await verifier.auth.signInWithPassword({ email:session.user.email,password });
        try {
          if (login.error || login.data.user?.id !== session.user.id) {
            report(false, login.error?.status===429 ? 'Zu viele Versuche. Warte kurz.' : 'Das aktuelle Passwort wurde nicht bestätigt.'); return;
          }
          const approval = await verifier.rpc('banknote_approve_email',{ p_new: email });
          if (approval.error) throw approval.error;
        } finally {
          if (login.data.session) await verifier.auth.signOut({ scope:'local' }).catch(()=>undefined);
        }
        if ((await supabase.auth.getSession()).data.session?.user.id!==session.user.id) throw new Error();
        const { error } = await supabase.auth.updateUser({ email }, { emailRedirectTo: appBase() });
        if (error?.code==='insufficient_aal') { report(false,'Bestätige zuerst den Code deiner Authenticator-App in der Administration.'); return; }
        if (error) throw error;
        report(true, 'Bestätige den Link in der Mail an deine neue Adresse. Bis dahin bleibt deine aktuelle Adresse gültig.');
      } else if (mode === 'admin-email') {
        const code = String(form.get('admin-email-code') ?? '').trim().toLowerCase();
        const password = String(form.get('admin-email-password') ?? '');
        const field = source.elements.namedItem('admin-email-password');
        if (field instanceof HTMLInputElement) field.value = '';
        if (profile.workspace || !session.user.email || !password || !/^[a-f0-9]{32}$/.test(code)) {
          report(false, 'Gib den Code aus der E-Mail und dein aktuelles Passwort ein.'); return;
        }
        const verifier = mailFlowClient();
        const login = await verifier.auth.signInWithPassword({ email: session.user.email, password });
        const proof = login.data.session?.access_token;
        try {
          if (login.error || !proof || login.data.user?.id !== session.user.id) {
            report(false, login.error?.status === 429 ? 'Zu viele Versuche. Warte kurz.' : 'Das aktuelle Passwort wurde nicht bestätigt.'); return;
          }
          if ((await supabase.auth.getSession()).data.session?.user.id !== session.user.id) return;
          await accountCall({ action: 'confirm-admin-email', code }, undefined, proof);
        } catch (err) {
          report(false, err instanceof AccountError ? err.message : 'Änderung konnte nicht bestätigt werden.'); return;
        } finally {
          if (proof) await verifier.auth.signOut({ scope: 'local' }).catch(() => undefined);
        }
        source.reset();
        report(true, 'E-Mail-Adresse bestätigt. Verwende beim nächsten Login die neue Adresse.');
        if ((await supabase.auth.getSession()).data.session?.user.id === session.user.id) {
          await supabase.auth.refreshSession().catch(() => undefined);
          refresh();
        }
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
        const verifier = mailFlowClient();
        try {
          const login = await verifier.auth.signInWithPassword({ email: session.user.email, password });
          if (login.error || login.data.user.id !== session.user.id) { report(false, 'Das aktuelle Passwort wurde nicht bestätigt.'); return; }
          const level = await verifier.auth.mfa.getAuthenticatorAssuranceLevel();
          if (level.error) throw level.error;
          if (level.data?.nextLevel === 'aal2' && level.data.currentLevel !== 'aal2') {
            const factors = await verifier.auth.mfa.listFactors();
            const factorId = factors.data?.totp[0]?.id;
            const code = String(form.get('totp') ?? '').trim();
            if (!factorId || !/^\d{6}$/.test(code) || (await verifier.auth.mfa.challengeAndVerify({ factorId, code })).error) {
              report(false, 'Gib zusätzlich den aktuellen Code aus deiner Authenticator-App ein.'); return;
            }
          }
          const proof = (await verifier.auth.getSession()).data.session?.access_token;
          if (!proof) throw new Error('Keine Bestätigung der Sitzung.');
          await accountCall({ action: 'self-delete', confirm: 'LÖSCHEN' }, undefined, proof);
        } finally { await verifier.auth.signOut({ scope: 'local' }).catch(() => undefined); }
        await signOutAndClearDevice(session.user.id);
        navigate('/anmelden', { replace: true });
      }
    } catch (err) {
      report(false, mode === 'delete' && err instanceof Error && err.message.startsWith('Konto ist gesperrt')
        ? 'Das Konto ist gesperrt. Die endgültige Löschung steht noch aus; bitte kontaktiere die Betreuung.' : 'Nicht abgeschlossen. Prüfe deine Eingaben und versuche es erneut.');
    } finally { setBusy(undefined); }
  }
  function message(mode: Mode) { return feedback?.mode === mode ? (feedback.ok ? <p role="status" className="account-notice">{feedback.text}</p> : <ErrorMessage text={feedback.text} />) : null; }
  return <section className="account-settings" aria-labelledby="profile-title">
    <header className="account-section-title"><h1 id="profile-title">Konto</h1></header>
    <div className="account-settings-grid">
      <AvatarEditor name={profile.displayName} value={session.user.user_metadata?.[avatarMetadataKey]} offline={offline} />
      <OfflinePanel owner={session.user.id} offline={offline} />
      <form className="panel content-panel account-form" onSubmit={e => void submit(e,'profile')}>
        <h2>Persönlich</h2><fieldset disabled={Boolean(busy)||offline}>
          <Field label="Anzeigename"><input name="name" autoComplete="nickname" defaultValue={profile.displayName} maxLength={80} required /></Field>
          {message('profile')}<button className="btn primary">Namen speichern</button>
        </fieldset>
      </form>
      <form className="panel content-panel account-form" key={profile.requestedEmail ?? session.user.email} onSubmit={e => void submit(e,'email')}>
        <h2>E-Mail-Adresse</h2><fieldset disabled={Boolean(busy)||offline}>
          <p className="account-mail">Aktuell: <strong>{session.user.email}</strong></p>
          {profile.requestedEmail && <p className="account-notice">Für dein Konto wurde eine neue Adresse vorgeschlagen. Prüfe sie, bevor du die Änderung anforderst.</p>}
          <Field label="Neue E-Mail-Adresse"><input name="new-email" type="email" autoComplete="email" defaultValue={profile.requestedEmail ?? ''} maxLength={254} required /></Field>
          <Field label="Aktuelles Passwort"><input name="email-current" type="password" autoComplete="current-password" maxLength={512} required /></Field>
          {message('email')}<button className="btn secondary">Bestätigung anfordern</button>
        </fieldset>
      </form>
      {!profile.workspace && <details className="panel content-panel">
        <summary>E-Mail-Änderung per Code bestätigen</summary>
        <form className="account-form" onSubmit={e => void submit(e,'admin-email')}>
          <fieldset disabled={Boolean(busy) || offline}>
            <p className="muted">Falls die Administration eine Adressänderung angestoßen hat, findest du den Code in der Mail an deine neue Adresse.</p>
            <Field label="Bestätigungscode"><input name="admin-email-code" type="text" autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} maxLength={32} pattern="[0-9a-fA-F]{32}" required /></Field>
            <Field label="Aktuelles Passwort"><input name="admin-email-password" type="password" autoComplete="current-password" maxLength={512} required /></Field>
            {message('admin-email')}<button className="btn secondary">Neue Adresse bestätigen</button>
          </fieldset>
        </form>
      </details>}
      <form className="panel content-panel account-form" onSubmit={e => void submit(e,'password')}>
        <h2>Passwort ändern</h2><fieldset disabled={Boolean(busy)||offline}>
          <Field label="Aktuelles Passwort"><input name="current" type="password" autoComplete="current-password" maxLength={512} required /></Field>
          <NewPassword />{message('password')}<button className="btn secondary">Passwort speichern</button>
        </fieldset>
      </form>
      {!profile.workspace && <details className="panel content-panel account-danger"><summary>Konto unwiderruflich löschen</summary>
        <form className="account-form" onSubmit={e => void submit(e,'delete')}><fieldset disabled={Boolean(busy)||offline}>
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
