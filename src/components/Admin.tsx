import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, NavLink, Route, Routes, useParams } from 'react-router-dom';
import { AccountError, accountCall } from '../lib/account';
import { readOnlyAlbum } from '../lib/db';
import type { AlbumData } from '../lib/db';
import { AlbumViewer } from '../lib/usePhotos';
import { groupCollection } from '../lib/model';
import { collectionSeries } from '../lib/series-assignment';
import { supabase } from '../lib/supabase';
import { Album } from './Album';
import { Atlas } from './Atlas';
import { TimeMachine } from './TimeMachine';
import { Statistics } from './Statistics';
import { ErrorMessage, Field } from './ui';

const root = '/verwaltung';
const date = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
const relative = new Intl.RelativeTimeFormat('de-DE', { numeric: 'auto' });
const states = { online: 'Aktiv', offline: 'Offline', blocked: 'Gesperrt', pending: 'Unbestätigt', deleting: 'Löschung offen' };
type Person = { id: string; name: string; email: string; role: 'user' | 'admin'; created_at: string; last_sign_in_at: string | null; seen: string | null; status: keyof typeof states; notes: number; series: number };
type ListResult = { total: number; rows: Person[] };
type Audit = { id: number; logged_at: string; actor_id: string; target_id: string | null; action: string };
function NotFound() { return <section className="panel content-panel"><h1>Seite nicht gefunden</h1><Link to="/">Zum Album</Link></section>; }
function friendly(err: unknown) { return err instanceof AccountError ? err.message : 'Aktion nicht abgeschlossen. Bitte erneut versuchen.'; }
function Recent({ time }: { time: string | null }) {
  if (!time) return <small>Noch keine Aktivität</small>;
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(time)) / 60_000));
  const hint = minutes < 60 ? relative.format(-minutes,'minute') : minutes < 1440 ? relative.format(-Math.floor(minutes/60),'hour') : relative.format(-Math.floor(minutes/1440),'day');
  return <><small>{hint}</small><time dateTime={time}>{date.format(new Date(time))}</time></>;
}
function AdminMfa({ refresh }: { refresh: () => void }) {
  const [factorId, setFactor] = useState('');
  const [secret, setSecret] = useState('');
  const [qr, setQr] = useState('');
  const [needsSetup, setNeedsSetup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function prepare() {
    if (!supabase || busy) return;
    setBusy(true); setError('');
    try {
      const list = await supabase.auth.mfa.listFactors();
      if (list.error) throw list.error;
      if (list.data.totp[0]) { setFactor(list.data.totp[0].id); return; }
      const setup = await supabase.auth.mfa.enroll({ factorType: 'totp', issuer: 'Banknotenalbum' });
      if (setup.error) throw setup.error;
      setFactor(setup.data.id); setSecret(setup.data.totp.secret); setNeedsSetup(true);
      if (setup.data.totp.qr_code.startsWith('data:image/svg+xml')) setQr(setup.data.totp.qr_code);
    } catch { setError('Der zweite Faktor konnte nicht vorbereitet werden. Prüfe die TOTP-Einstellungen in Supabase.'); }
    finally { setBusy(false); }
  }
  async function confirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!supabase || busy || !factorId) return;
    const code = String(new FormData(e.currentTarget).get('code') ?? '').trim();
    setBusy(true); setError('');
    try {
      const result = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
      if (result.error) throw result.error;
      setSecret(''); setQr(''); refresh();
    } catch { setError('Der Code ist falsch oder abgelaufen. Öffne deine Authenticator-App und versuche es erneut.'); }
    finally { setBusy(false); }
  }
  return <section className="panel content-panel account-form"><p className="account-eyebrow">ADMINISTRATION</p><h1>Zweiten Faktor bestätigen</h1>
    <p className="muted">Für die Nutzerverwaltung benötigst du einen zeitbasierten Code (TOTP) aus deiner Authenticator-App.</p>
    {!factorId ? <button className="btn primary" disabled={busy} onClick={() => void prepare()}>Authenticator verwenden oder einrichten</button> :
      <form onSubmit={confirm}><fieldset disabled={busy}>
        {needsSetup && secret && <div className="account-notice">{qr && <img className="admin-mfa-qr" width={144} height={144} src={qr} alt="QR-Code für deine Authenticator-App"/>}
          <details open={!qr}><summary>Einrichtungsschlüssel anzeigen</summary>
            <p>Wähle in deiner Authenticator-App „Einrichtungsschlüssel eingeben“ (zeitbasiert). Teile diesen Schlüssel nicht.</p>
            <code className="admin-mfa-code">{secret}</code>
          </details></div>}
        <Field label="Sechsstelliger Code"><input name="code" pattern="[0-9]{6}" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required /></Field>
        <button className="btn primary">Verifizieren</button>
      </fieldset></form>}
    <ErrorMessage text={error} />
  </section>;
}

type Action = 'rename' | 'email-request' | 'block' | 'unblock' | 'reset' | 'delete';
const actionLabel: Record<Action,string> = { rename: 'Anzeigename speichern', 'email-request': 'E-Mail-Änderung vorschlagen',
 block: 'Zugriff sperren', unblock: 'Zugriff freigeben', reset: 'Reset-Mail auslösen', delete: 'Endgültig löschen' };
function PersonActions({ person, reload, done }: { person: Person; reload: () => void; done: (text: string) => void }) {
  const [action, setAction] = useState<Action>('reset');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (person.role === 'admin') return <span className="muted">Geschützt</span>;
  const deleting = person.status === 'deleting';
  const chosen = deleting ? 'delete' : action === 'block' && person.status === 'blocked' ? 'unblock' : action;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    const values = new FormData(event.currentTarget);
    try {
      const result = await accountCall<{ auditPending?: boolean }>({ action: chosen, target: person.id, value: values.get('value'), confirm: values.get('confirm') });
      done(result.auditPending ? 'Aktion abgeschlossen; Protokolleintrag konnte nicht bestätigt werden.' : chosen === 'email-request' ? 'Vorschlag gespeichert. Die Person startet die Bestätigung in ihrem Profil.' : chosen === 'reset' ? 'Reset-Mail angefordert.' : 'Aktion abgeschlossen.');
      reload();
    } catch (err) { setError(friendly(err)); if (chosen === 'delete' && err instanceof AccountError && err.status === 503) reload(); }
    finally { setBusy(false); }
  }
  return <details className="admin-actions"><summary>Aktionen</summary><form className="account-form" onSubmit={submit}><fieldset disabled={busy}>
    {!deleting && <Field label="Aktion"><select value={action} onChange={e => { setAction(e.target.value as Action); setError(''); }}>
      <option value="reset">Reset-Mail</option><option value="rename">Name ändern</option><option value="email-request">E-Mail vorschlagen</option>
      <option value="block">{person.status === 'blocked' ? 'Entsperren' : 'Sperren'}</option><option value="delete">Konto löschen</option>
    </select></Field>}
    {chosen === 'rename' && <Field label="Neuer Anzeigename"><input name="value" defaultValue={person.name} maxLength={80} required /></Field>}
    {chosen === 'email-request' && <Field label="Vorgeschlagene E-Mail"><input name="value" type="email" maxLength={254} required /></Field>}
    {chosen === 'delete' && <><p className="account-notice">Konto, Sammlung und Fotos werden dauerhaft gelöscht. Wenn die Sammlung erhalten bleiben soll, sperre stattdessen das Konto.</p>
      <Field label="LÖSCHEN eingeben"><input name="confirm" pattern="LÖSCHEN" autoComplete="off" required /></Field></>}
    <button className={`btn compact ${chosen === 'delete' ? 'danger' : 'secondary'}`}>{actionLabel[chosen]}</button>
    <ErrorMessage text={error} />
  </fieldset></form></details>;
}

function AdminList() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState({ search:'', role:'', status:'', sort:'new' });
  const [page, setPage] = useState(0);
  const [rev, setRev] = useState(0);
  const [list, setList] = useState<ListResult>();
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(false);
  const [notice, setNotice] = useState('');
  const [inviting, setInviting] = useState(false);
  const [audit, setAudit] = useState<Audit[] | null>(null);
  const reload = () => setRev(n => n+1);
  useEffect(() => {
    const controller = new AbortController();
    setError(''); setList(undefined);
    void accountCall<ListResult>({ action: 'list', ...query, page }, controller.signal).then(value => {
      if (!controller.signal.aborted) { if (page > 0 && page*25 >= value.total) setPage(Math.max(0,Math.ceil(value.total/25)-1)); else setList(value); }
    }, err => {
      if (controller.signal.aborted) return;
      if (err instanceof AccountError && err.status === 404) { setMissing(true); setAudit(null); } else setError(friendly(err));
    });
    return () => controller.abort();
  }, [query, page, rev]);
  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (inviting) return;
    const form = event.currentTarget;
    setInviting(true); setNotice('');
    try {
      const result = await accountCall<{ auditPending?: boolean }>({ action:'invite', value:new FormData(form).get('email') });
      form.reset(); setNotice(result.auditPending ? 'Einladung ausgelöst; Protokolleintrag konnte nicht bestätigt werden.' : 'Einladung angefordert.'); reload();
    } catch (err) { setNotice(friendly(err)); }
    finally { setInviting(false); }
  }
  if (missing) return <NotFound/>;
  return <section className="admin-layout" aria-labelledby="admin-title">
    <header className="admin-header"><div><p className="account-eyebrow">ADMINISTRATION</p><h1 id="admin-title">Nutzerverwaltung</h1></div>
      <button className="btn secondary compact" type="button" onClick={reload}>Aktualisieren</button></header>
    <details className="panel content-panel"><summary>Nutzer einladen</summary><form className="account-form" onSubmit={invite}><fieldset disabled={inviting}>
      <Field label="E-Mail-Adresse"><input name="email" type="email" maxLength={254} required /></Field><button className="btn primary">Einladung senden</button>
    </fieldset></form></details>
    {notice && <p role="status" className="account-notice">{notice}</p>}
    <form className="panel content-panel" aria-label="Nutzer filtern" onSubmit={e => { e.preventDefault(); setQuery(q => ({ ...q, search:search.trim() })); setPage(0); }}>
      <div className="admin-filter-grid">
        <Field label="Name oder E-Mail"><input type="search" maxLength={150} value={search} onChange={e => setSearch(e.target.value)} /></Field>
        <Field label="Rolle"><select value={query.role} onChange={e => { setPage(0); setQuery({ ...query, role:e.target.value }); }}><option value="">Alle</option><option value="user">Nutzer</option><option value="admin">Admin</option></select></Field>
        <Field label="Status"><select value={query.status} onChange={e => { setPage(0); setQuery({ ...query, status:e.target.value }); }}><option value="">Alle</option>{Object.entries(states).map(([id,label]) => <option value={id} key={id}>{label}</option>)}</select></Field>
        <Field label="Sortierung"><select value={query.sort} onChange={e => { setPage(0); setQuery({ ...query, sort:e.target.value }); }}><option value="new">Neueste zuerst</option><option value="name">Name A–Z</option><option value="seen">Letzte Aktivität</option></select></Field>
      </div><button className="btn secondary compact">Suchen</button>
    </form>
    <ErrorMessage text={error} />
    {!list && !error && <p role="status">Nutzer werden geladen …</p>}
    {list && <><p className="muted" role="status">{list.total} {list.total === 1 ? 'Konto' : 'Konten'} · Aktiv = Nutzung in den letzten 5 Minuten</p>
      <div className="admin-rows">{list.rows.map(row => <article key={row.id} className="panel admin-row">
        <div className="admin-person"><h2>{row.name}</h2><p className="account-mail">{row.email}</p><small>{row.role === 'admin' ? 'Admin' : 'Nutzer'}</small></div>
        <div><span className="admin-badge" data-state={row.status}>{states[row.status]}</span><Recent time={row.seen}/></div>
        <div><small>Registriert</small><time dateTime={row.created_at}>{date.format(new Date(row.created_at))}</time>
          {row.last_sign_in_at && <small>Login: {date.format(new Date(row.last_sign_in_at))}</small>}</div>
        <div><p>{row.notes} Scheine · {row.series} Serien</p><Link to={`${root}/sammlung/${row.id}`} className="btn quiet compact">Sammlung ansehen</Link></div>
        <PersonActions person={row} reload={reload} done={setNotice}/>
      </article>)}</div>
      {list.total > 25 && <nav className="admin-toolbar admin-pagination" aria-label="Seiten der Nutzerliste">
        <button className="btn secondary compact" disabled={!page} onClick={() => setPage(n => n-1)}>Zurück</button>
        <span>Seite {page+1} / {Math.ceil(list.total/25)}</span><button className="btn secondary compact" disabled={(page+1)*25 >= list.total} onClick={() => setPage(n => n+1)}>Weiter</button></nav>}
    </>}
    <details className="panel content-panel" onToggle={e => {
      if (!e.currentTarget.open) { setAudit(null); return; }
      void accountCall<Audit[]>({ action:'audit' }).then(setAudit, err => setNotice(friendly(err)));
    }}><summary>Admin-Protokoll · letzte 100 Einträge</summary>
      {audit && (audit.length ? <ul className="admin-audit">{audit.map(item => <li key={item.id}><strong>{item.action}</strong> · {date.format(new Date(item.logged_at))}
        <br/><small>{item.actor_id === '00000000-0000-0000-0000-000000000000' ? 'SQL Editor' : item.actor_id} → {item.target_id ?? '–'}</small></li>)}</ul> : <p>Keine Aktionen protokolliert.</p>)}
    </details>
  </section>;
}

function CollectionReader({ target }: { target: string }) {
  const [data, setData] = useState<{ album: AlbumData; name: string; loadedAt: number }>();
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(false);
  const path = `${root}/sammlung/${target}`;
  const viewer = useMemo(() => ({ owner:target,path }), [target,path]);
  const countries = useMemo(() => data ? groupCollection(collectionSeries(data.album.series,data.album.notes),data.album.notes) : [], [data]);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const { name } = await accountCall<{ name: string }>({ action:'view', target },controller.signal);
        const album = await readOnlyAlbum(target);
        if (!controller.signal.aborted) setData({ album, name, loadedAt:Date.now() });
      } catch (err) { if (!controller.signal.aborted) { if (err instanceof AccountError && err.status === 404) setMissing(true); else setError(friendly(err)); } }
    })();
    return () => controller.abort();
  }, [target]);
  if (missing) return <NotFound/>;
  if (error) return <ErrorMessage text={error}/>;
  if (!data) return <p role="status">Sammlung wird geladen …</p>;
  return <section className="admin-layout">
    <Link to={root}>← Zur Nutzerverwaltung</Link>
    <div className="admin-readonly" role="status"><strong>Nur-Lese-Ansicht als Admin</strong><span>{data.name}</span></div>
    <nav className="admin-view-nav" aria-label="Sammlung in der Leseansicht">
      <NavLink className="btn secondary compact" to={path} end>Album</NavLink><NavLink className="btn secondary compact" to={`${path}/karte`}>Karte</NavLink>
      <NavLink className="btn secondary compact" to={`${path}/statistik`}>Statistik</NavLink><NavLink className="btn secondary compact" to={`${path}/zeitmaschine`}>Zeitmaschine</NavLink>
      <NavLink className="btn secondary compact" to={`${path}/backup`}>Backup-Übersicht</NavLink>
    </nav>
    <AlbumViewer.Provider value={viewer}><Routes>
      <Route index element={<Album countries={countries} onboarded />}/>
      <Route path="karte" element={<Atlas countries={countries}/>}/>
      <Route path="statistik" element={<Statistics countries={countries} loadedAt={data.loadedAt}/>}/>
      <Route path="zeitmaschine" element={<TimeMachine series={data.album.series} notes={data.album.notes}/>}/>
      <Route path="backup" element={<section className="panel content-panel"><h2>Backup-Übersicht</h2><p>{data.album.series.length} Serien · {data.album.notes.length} aktive Scheine · {data.album.photoRefs.length} Fotoseiten (einschließlich Papierkorb)</p>
        <p className="muted">JSON-Backups sind private Downloads der jeweiligen Person. Hier kannst du nichts importieren oder überschreiben.</p></section>}/>
      <Route path="*" element={<NotFound/>}/>
    </Routes></AlbumViewer.Provider>
  </section>;
}
function ReaderRoute() {
  const { id } = useParams();
  return id ? <CollectionReader key={id} target={id}/> : <NotFound/>;
}
export default function Admin({ access, refresh }: { access: 'locked' | 'open'; refresh: () => void }) {
  if (access === 'locked') return <AdminMfa refresh={refresh}/>;
  return <Routes><Route index element={<AdminList/>}/><Route path="sammlung/:id/*" element={<ReaderRoute/>}/><Route path="*" element={<NotFound/>}/></Routes>;
}
