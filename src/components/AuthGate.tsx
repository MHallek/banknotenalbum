import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { appBase, fetchProfile, isMailLink, passwordHint, passwordOkay, signOutAndClearDevice, signOutTab, touchAlbum } from '../lib/account';
import type { MailLink, Profile } from '../lib/account';
import { albumActivity, mailFlowClient, supabase } from '../lib/supabase';
import { ErrorMessage, Field, Icon } from './ui';
import { bindOffline, forgetBinding, localCopy, offlineOwner } from '../lib/offline-store';
import { networkFailure, OfflineError } from '../lib/request-error';
import './Account.css';

function AuthFrame({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return <main className="shell-width app-main auth-page account-gate">
    <section className="panel content-panel auth-card account-card" aria-labelledby="account-title">
      <div className="account-emblem" aria-hidden="true"><Icon name="album" size={25}/></div>
      <p className="account-eyebrow">BANKNOTENALBUM</p><h1 id="account-title" className="auth-title">{title}</h1>
      {subtitle && <p className="muted account-intro">{subtitle}</p>}{children}
    </section>
  </main>;
}
export function NewPassword() {
  return <Field label="Neues Passwort" hint={passwordHint}><input autoComplete="new-password" type="password" name="new-password" minLength={12} maxLength={72} required /></Field>;
}

function AccessForm({ mode }: { mode: 'login' | 'register' | 'reset' }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const navigate = useNavigate();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    const password = String(form.get('password') ?? '');
    setBusy(true); setError('');
    try {
      if (mode === 'login') {
        const { error: failure } = await supabase.auth.signInWithPassword({ email, password });
        if (failure) setError(failure.status === 429 ? 'Zu viele Versuche. Warte kurz und versuche es erneut.' : 'E-Mail-Adresse oder Passwort stimmen nicht.');
        else navigate('/', { replace: true });
      } else if (mode === 'register') {
        const display_name = String(form.get('display-name') ?? '').trim();
        if (!display_name || !passwordOkay(password)) { setError('Prüfe Anzeigename und Passwortregeln.'); return; }
        const result = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: appBase(), data: { display_name } } });
        if (result.data.session) {
          await supabase.auth.signOut({ scope: 'local' });
          setError('Registrierung momentan nicht verfügbar.');
        } else if (result.error?.status === 429 || result.error?.status && result.error.status >= 500) setError('Anfrage gerade nicht möglich. Bitte versuche es später erneut.');
        else if (result.error?.code === 'weak_password') setError(passwordHint);
        else setDone(true);
      } else {
        const { error: failure } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: appBase() });
        if (failure?.status === 429 || failure?.status && failure.status >= 500) setError('Versand gerade nicht möglich. Bitte versuche es später erneut.');
        else setDone(true);
      }
    } catch { setError('Der Dienst ist gerade nicht erreichbar. Bitte versuche es erneut.'); }
    finally { setBusy(false); }
  }
  const title = mode === 'login' ? 'Deine Sammlung wartet.' : mode === 'register' ? 'Dein eigenes Album' : 'Passwort vergessen?';
  return <AuthFrame title={title} subtitle={mode === 'register' ? 'Ein privates Album für deine Banknoten. Bestätige nach der Registrierung deine E-Mail-Adresse.' : mode === 'login' ? 'Melde dich an, um dein Banknotenalbum zu öffnen.' : 'Wir schicken dir einen Link, mit dem du ein neues Passwort setzen kannst.'}>
    {done ? <p role="status" className="account-notice">{mode === 'register'
      ? 'Wenn wir für diese Adresse eine Registrierung fortsetzen können, erhältst du eine E-Mail. Schau auch im Spamordner nach.'
      : 'Wenn ein Konto zu dieser Adresse gehört, erhältst du einen Reset-Link. Schau auch im Spamordner nach.'}</p>
    : <form className="account-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        {mode === 'register' && <Field label="Anzeigename"><input name="display-name" autoComplete="nickname" maxLength={80} required /></Field>}
        <Field label="E-Mail-Adresse"><input name="email" type="email" autoComplete="username" maxLength={254} required /></Field>
        {mode !== 'reset' && <Field label="Passwort" hint={mode === 'register' ? passwordHint : undefined}>
          <input name="password" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} minLength={mode === 'register' ? 12 : undefined} maxLength={mode === 'register' ? 72 : 512} required />
        </Field>}
        <ErrorMessage text={error} />
        <button className="btn primary" disabled={busy}>{busy ? 'Einen Moment …' : mode === 'login' ? 'Anmelden' : mode === 'register' ? 'Konto erstellen' : 'Reset-Link anfordern'}</button>
      </fieldset>
    </form>}
    <nav className="account-links" aria-label="Konto-Zugänge">{mode === 'login' ? <><Link to="/registrieren">Konto erstellen</Link><Link to="/passwort-vergessen">Passwort vergessen</Link></> : <Link to="/anmelden">Zur Anmeldung</Link>}</nav>
  </AuthFrame>;
}

function VerifyLink() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [step, setStep] = useState<'link' | 'password' | 'done'>('link');
  const [kind, setKind] = useState<MailLink>();
  const [emailPending,setEmailPending] = useState(false);
  const [owner, setOwner] = useState<{ id: string; email?: string }>();
  const flow = useRef<ReturnType<typeof mailFlowClient> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const token = params.get('token_hash');
  const type = params.get('type');
  const valid = isMailLink(type) && Boolean(token && /^[a-zA-Z0-9_-]{16,256}$/.test(token));
  async function verify() {
    if (!supabase || !token || !isMailLink(type) || !valid || busy) return;
    // Capture first, then remove the credential from the address bar. Never verify on GET/mount.
    setBusy(true); setError(''); setKind(type);
    navigate('/auth/bestaetigen', { replace: true });
    try {
      const client = flow.current ??= mailFlowClient();
      const { data, error: failure } = await client.auth.verifyOtp({ token_hash: token, type });
      if (failure) throw failure;
      if (type === 'recovery' || type === 'invite') {
        if (!data.session || !data.user) throw new Error();
        setOwner({ id: data.user.id, email: data.user.email }); setStep('password');
      } else {
        if (type==='email_change') {
          setEmailPending(!data.session);
          if (data.session && data.user && (await supabase.auth.getSession()).data.session?.user.id===data.user.id) {
            await supabase.auth.refreshSession().catch(()=>undefined);
          }
        }
        if (data.session) await client.auth.signOut({ scope: 'local' }).catch(()=>undefined);
        setStep('done');
      }
    } catch { setError('Dieser Link ist ungültig, abgelaufen oder wurde bereits verwendet.'); }
    finally { setBusy(false); }
  }
  async function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const client = flow.current;
    if (!client || busy || !owner) return;
    const password = String(new FormData(event.currentTarget).get('new-password') ?? '');
    if (!passwordOkay(password)) { setError(passwordHint); return; }
    setBusy(true); setError('');
    try {
      if ((await client.auth.getUser()).data.user?.id !== owner.id) throw new Error();
      const result = await client.auth.updateUser({ password });
      if (result.error) throw result.error;
      const sameTabAccount = (await supabase?.auth.getSession())?.data.session?.user.id === owner.id;
      const out = await client.auth.signOut({ scope: 'global' });
      if (out.error) await client.auth.signOut({ scope: 'local' });
      if (sameTabAccount) await signOutTab();
      setStep('done');
    } catch { setError('Das Passwort konnte nicht gesetzt werden. Prüfe die Regeln oder fordere einen neuen Link an.'); }
    finally { setBusy(false); }
  }
  return <AuthFrame title={step === 'password' ? 'Neues Passwort wählen' : step === 'done' ? 'Schritt abgeschlossen' : 'E-Mail-Link bestätigen'}>
    <ErrorMessage text={error} />
    {step === 'link' && (valid || busy ? <><p className="muted">Mit diesem Link fährst du im Konto fort, für das die E-Mail verschickt wurde.</p><button type="button" className="btn primary" disabled={busy} onClick={() => void verify()}>{busy ? 'Wird geprüft …' : 'Link bestätigen'}</button></>
      : !error ? <p>Dieser Link ist nicht vollständig. Öffne den Link aus deiner E-Mail erneut.</p> : null)}
    {step === 'password' && <form className="account-form" onSubmit={update}><fieldset disabled={busy}><p className="account-mail">Konto: <strong>{owner?.email}</strong></p><NewPassword/><button className="btn primary">Passwort speichern</button></fieldset></form>}
    {step === 'done' && <p role="status" className="account-notice">{kind === 'email_change' ? (emailPending?'Dieser Link wurde bestätigt. Die Adresse ändert sich erst, sobald alle erforderlichen Bestätigungen vorliegen.':'Deine neue E-Mail-Adresse wurde bestätigt. Melde dich mit ihr an.')
      : kind === 'recovery' || kind === 'invite' ? 'Dein Passwort ist gesetzt. Melde dich jetzt damit an.' : 'Deine E-Mail-Adresse wurde bestätigt. Melde dich jetzt an.'}</p>}
    <nav className="account-links" aria-label="Weiter zum Konto">
      {step !== 'password' && !busy && <Link to='/anmelden'>Weiter zur Anmeldung</Link>}
      {error && step !== 'password' && <Link to="/passwort-vergessen">Neuen Reset-Link anfordern</Link>}
    </nav>
  </AuthFrame>;
}

function SignedIn({ session, children }: { session: Session; children: (session: Session, profile: Profile, refresh: () => void) => ReactNode }) {
  const [profile, setProfile] = useState<Profile>();
  const [fault, setFault] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState(false);
  const [reload, bump] = useState(0);
  const { pathname } = useLocation();
  useEffect(() => {
    const controller = new AbortController();
    let sequence = 0;
    function load() {
      const run = ++sequence;
      const owner = session.user.id;
      const accept = (p:Profile) => { if (!controller.signal.aborted && sequence===run) { setProfile(p);setFault(false); } };
      const fail = () => { if (!controller.signal.aborted && sequence===run) { forgetBinding();setProfile(undefined);setFault(true); } };
      const request = navigator.onLine ? fetchProfile(owner, controller.signal) : Promise.reject(new OfflineError());
      void request.then(p=>{
        if (controller.signal.aborted || sequence!==run) return;
        bindOffline(owner); accept(p);
      },async err=>{
        if (controller.signal.aborted || sequence!==run) return;
        if (networkFailure(err) && await localCopy(owner).catch(()=>undefined)) {
          accept({displayName:'Mein Album',theme:'dark',language:'de',requestedEmail:null});
        } else fail();
      });
    }
    function focus() { if (!document.hidden) load(); }
    load();
    const timer = window.setInterval(focus, 60_000);
    window.addEventListener('online',focus); window.addEventListener('offline',focus);
    document.addEventListener('visibilitychange', focus);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener('visibilitychange', focus); window.removeEventListener('online',focus); window.removeEventListener('offline',focus); };
  }, [session.access_token, pathname, reload]);
  useEffect(() => {
    if (!profile) return;
    const ping = () => touchAlbum();
    const show = () => { if (!document.hidden) touchAlbum(); };
    touchAlbum(true);
    window.addEventListener('pointerdown', ping, { passive: true }); window.addEventListener('keydown', ping); window.addEventListener(albumActivity, ping);
    document.addEventListener('visibilitychange', show);
    return () => { window.removeEventListener('pointerdown', ping); window.removeEventListener('keydown', ping); window.removeEventListener(albumActivity, ping); document.removeEventListener('visibilitychange', show); };
  }, [Boolean(profile), pathname, session.user.id]);
  if (!profile && fault) return <AuthFrame title="Sitzung nicht verfügbar" subtitle="Deine Sitzung ist abgelaufen, das Konto lässt kein Album zu oder der Dienst ist nicht erreichbar.">
    <div className="account-links"><button className="btn secondary" onClick={() => bump(n => n+1)}>Erneut versuchen</button>
      <button className="btn quiet" disabled={leaving} onClick={() => {
        if (!window.confirm('Bei der Abmeldung werden eine Gerätekopie und nicht synchronisierte Entwürfe dieses Kontos entfernt. Fortfahren?')) return;
        setLeaving(true); setLeaveError(false);
        void signOutAndClearDevice(session.user.id).catch(() => setLeaveError(true)).finally(() => setLeaving(false));
      }}>Abmelden</button></div>
      {leaveError && <ErrorMessage text="Abmelden nicht abgeschlossen. Versuche es erneut." />}
  </AuthFrame>;
  if (!profile) return <AuthFrame title="Album wird geöffnet"><p role="status">Einen Moment …</p></AuthFrame>;
  return <>{children(session, profile, () => bump(n => n+1))}</>;
}

export function AuthGate({ children }: { children: (session: Session, profile: Profile, refresh: () => void) => ReactNode }) {
  const [session, setSession] = useState<Session | null>();
  const { pathname } = useLocation();
  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, next) => {
      const old = offlineOwner();
      if (event==='SIGNED_OUT' || (next && old && next.user.id!==old)) {
        forgetBinding();
      }
      setSession(next);
    });
    return () => subscription.unsubscribe();
  }, []);
  if (!supabase) return <AuthFrame title="Supabase fehlt" subtitle="Trage die Projekt-URL und den Publishable Key ein und veröffentliche die App erneut."/>;
  if (pathname === '/auth/bestaetigen') return <VerifyLink />;
  if (session === undefined) return <AuthFrame title="Anmeldung wird vorbereitet"><p role="status">Einen Moment …</p></AuthFrame>;
  if (session) return <SignedIn key={session.user.id} session={session}>{children}</SignedIn>;
  const mode = pathname === '/registrieren' ? 'register' : pathname === '/passwort-vergessen' ? 'reset' : 'login';
  if (mode === 'login' && pathname !== '/' && pathname !== '/anmelden') return <AuthFrame title="Seite nicht gefunden"><Link to="/anmelden">Zur Anmeldung</Link></AuthFrame>;
  return <AccessForm key={mode} mode={mode} />;
}
