import { appUpdateModalOpen, withAppUpdateBlock } from './lib/app-update-guard';
import { Component, lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { ReactNode } from 'react';
import { Link, matchPath, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AddEntry } from './components/AddEntry';
import { AppUpdateNotice } from './components/AppUpdateNotice';
import { Album, AlbumStatus } from './components/Album';
import { AlbumTrash } from './components/AlbumTrash';
import { Atlas } from './components/Atlas';
import { AuthGate } from './components/AuthGate';
import { AccountMenu, AccountMenuLinks, Profile } from './components/Profile';
import { avatarMetadataKey } from './components/AccountAvatar';
import { signOutAndClearDevice } from './lib/account';
import type { Profile as AccountProfile } from './lib/account';
import { TimeMachine } from './components/TimeMachine';
import { Backup } from './components/Backup';
import { Catalog } from './components/Catalog';
import { NoteForm } from './components/NoteForm';
import { SeriesForm } from './components/SeriesForm';
import { MotifSearchRedirect } from './components/MotifSearchRedirect';
import './HeaderNavigation.css';
import { Feedback } from './components/Feedback';
import { Statistics, StatisticsStatus } from './components/Statistics';
import { BackLink, ErrorMessage, Icon, PageTitle } from './components/ui';
import { errorText, flushDrafts, onAlbumChange, readAlbum } from './lib/db';
import { localCopy, offlineEvent, offlineOwner, queued } from './lib/offline-store';
import type { OfflineChange } from './lib/offline-store';
import { networkFailure, OfflineError } from './lib/request-error';
import type { AlbumData } from './lib/db';

import { PhotoRevision } from './lib/usePhotos';
import { groupCollection } from './lib/model';
import { collectionSeries, isUnassigned } from './lib/series-assignment';
import { catalogById, catalogCollectionIndex, matchingCatalogSeries } from './lib/catalog';
import type { LiveSeries, Note, Series } from './lib/model';

const Admin = lazy(() => import('./components/Admin'));

const secondaryNavigation = [
  ['/katalog', 'Weltkatalog'], ['/zeitmaschine', 'Zeitmaschine'], ['/statistik', 'Statistik'],
] as const;

// Keep the existing accessible page headings independent of the navigation.
function sectionHeading(pathname: string) {
  const path = pathname.replace(/\/+$/u, '').toLowerCase() || '/';
  if (path === '/') return 'Album';
  if (path === '/karte') return 'Karte';
  const secondary = secondaryNavigation.find(([route]) => route === path);
  if (secondary && path !== '/statistik') return secondary[1];
  if (path === '/backup') return 'Backup';
  if (path === '/feedback') return 'Feedback';
  if (path === '/neu') return 'Schein hinzufügen';
  if (path === '/serie/neu') return 'Neue Serie';
  if (/^\/schein\/[^/]+$/u.test(path)) return 'Schein bearbeiten';
  if (/^\/serie\/[^/]+$/u.test(path)) return 'Serie bearbeiten';
}

function AlbumHeader({ albumHref, readerPath, section, navigationKey, showAdd, mobileAccount, children }: {
  albumHref: string; readerPath?: string; section: string; navigationKey: string; showAdd: boolean;
  mobileAccount?: { profile: AccountProfile; leaving: boolean; logout: () => void }; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const overflow = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const prefix = readerPath ?? '';
  const secondaryActive = secondaryNavigation.some(([path]) => section === path || section.startsWith(`${path}/`));
  useEffect(() => { setOpen(false); }, [navigationKey]);
  useEffect(() => {
    if (!open) return;
    const mobile = window.matchMedia('(max-width: 740px)');
    const closeOnDesktop = () => { if (!mobile.matches) setOpen(false); };
    const dismiss = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && !overflow.current?.contains(target) && !target.closest('dialog[open]')) setOpen(false);
    };
    mobile.addEventListener('change', closeOnDesktop);
    document.addEventListener('pointerdown', dismiss, true);
    return () => {
      mobile.removeEventListener('change', closeOnDesktop);
      document.removeEventListener('pointerdown', dismiss, true);
    };
  }, [open]);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  return <header className="topbar redesigned-topbar"><div className="shell-width topbar-body">
    <Link to={albumHref} className="brand" aria-label="Banknotenalbum – zum Album">
      <span className="brand-icon"><Icon name="album" size={22} /></span><span className="brand-wordmark">Banknotenalbum</span>
    </Link>
    <nav aria-label="Hauptnavigation" className="site-nav">
      <NavLink to={albumHref} end>Album</NavLink>
      <NavLink to={`${prefix}/karte`}>Karte</NavLink>
      {secondaryNavigation.map(([path, label]) => <NavLink key={path} className="header-desktop-link" to={`${prefix}${path}`}>{label}</NavLink>)}
    </nav>
    <div className="header-overflow" ref={overflow} onKeyDown={event => {
      // Add renders a portaled dialog: Escape belongs to the dialog first.
      if (open && event.key === 'Escape' && event.target instanceof Node && event.currentTarget.contains(event.target)) {
        event.preventDefault(); close();
      }
    }} onBlur={event => {
      const next = event.relatedTarget;
      if (open && next instanceof Element && !event.currentTarget.contains(next) && !next.closest('dialog[open]')) setOpen(false);
    }}>
      {showAdd && <div className="header-mobile-add" onClick={event => { if (event.currentTarget.contains(event.target as Node)) setOpen(false); }}><AddEntry /></div>}
      <button className={`header-burger${secondaryActive ? ' is-current' : ''}`} ref={trigger} type="button"
        aria-label="Weitere Navigation" aria-controls={panelId} aria-expanded={open} onClick={() => setOpen(value => !value)}>
        <svg aria-hidden="true" focusable="false" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
      </button>
      <div className="header-menu-panel" id={panelId} data-open={open}>
        <nav className="header-menu-links" aria-label="Weitere Bereiche">
          {secondaryNavigation.map(([path, label]) => <NavLink key={path} to={`${prefix}${path}`}>{label}</NavLink>)}
        </nav>
        <div className="topbar-tools">{children}</div>
        {mobileAccount && <div className="header-menu-account">
          <AccountMenuLinks {...mobileAccount} close={close} hideName />
        </div>}
      </div>
    </div>
  </div></header>;
}

function NeedsInternet() { return <section className="panel content-panel"><h2>Gerade offline</h2><p>Das geht wieder, sobald Supabase erreichbar ist. Du kannst weiterhin Fotos ansehen und neue Scheine vormerken.</p><Link to="/">Zur Sammlung</Link></section>; }

function MissingPage({ title = 'Seite nicht gefunden' }: { title?: string }) {
  return <><BackLink /><PageTitle kicker="BANKNOTENALBUM" title={title} description="Vielleicht wurde der Eintrag gelöscht oder der Link gehört zu einer anderen Sammlung." /></>;
}
function NewNote({ series }: { series: Series[] }) {
  const [params] = useSearchParams();
  const entry = catalogById(params.get('katalog'));
  const initialSeries = entry ? matchingCatalogSeries(entry, catalogCollectionIndex(series)) : series.find(row => row.id === params.get('serie'));
  const candidate = params.get('nennwert') ?? '';
  const expected = entry?.expected ?? initialSeries?.expected ?? [];
  const preset = expected.includes(candidate) ? candidate : '';
  return <NoteForm key={JSON.stringify([entry?.id ?? initialSeries?.id, preset])} series={series}
    initialSeries={initialSeries} catalogEntry={entry} preset={preset} />;
}
function EditNote({ series, notes, revision }: { series: Series[]; notes: Note[]; revision: number }) {
  const { id } = useParams();
  const note = notes.find(row => row.id === id);
  const initialSeries = series.find(row => row.id === note?.seriesId);
  return note && initialSeries ? <NoteForm key={note.id} note={note} series={series} initialSeries={initialSeries} revision={revision} /> : <MissingPage title="Schein nicht gefunden" />;
}
function EditSeries({ series, notes }: { series: LiveSeries[]; notes: Note[] }) {
  const { id } = useParams();
  const [params] = useSearchParams();
  const row = series.find(item => item.id === id);
  if (!row || isUnassigned(row)) return <MissingPage title="Serie nicht gefunden" />;
  const entry = catalogById(params.get('katalog'));
  const suggestion = entry && !row.expected.length && matchingCatalogSeries(entry, catalogCollectionIndex(series))?.id === row.id ? entry : undefined;
  const inSeries = notes.filter(note => note.seriesId === row.id);
  return <SeriesForm key={JSON.stringify([row.id, entry?.id])} series={series} existing={row} suggested={suggestion?.expected}
    copies={inSeries.length} owned={new Set(inSeries.map(note => note.denomination))} />;
}

export function App() {
  return <AuthGate>{(session, profile, refresh) => <PrivateAlbum key={session.user.id} session={session} profile={profile} refreshProfile={refresh} />}</AuthGate>;
}

function PrivateAlbum({ session, profile, refreshProfile }: { session: Session; profile: AccountProfile; refreshProfile: () => void }) {
  const [data, setData] = useState<AlbumData & { loadedAt: number }>();
  const [failure, setFailure] = useState('');
  const [logoutError, setLogoutError] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(true);
  const owner = session.user.id;
  const showingCopy = useRef(false);
  const [offline,setOffline] = useState(!navigator.onLine);
  const [draftCount,setDraftCount] = useState(0);
  const [syncIssue,setSyncIssue] = useState(false);
  const [reload, setReload] = useState(0);
  const groups = useMemo(() => data ? groupCollection(collectionSeries(data.series, data.notes), data.notes) : [], [data]);
  const { pathname, key: navigationKey } = useLocation();
  const navigate = useNavigate();
  const reader = profile.workspace === 'open' && !offline ? matchPath('/verwaltung/sammlung/:id/*', pathname) : null;
  const readerPath = reader?.pathnameBase;
  const section = readerPath ? pathname.slice(readerPath.length).replace(/\/+$/, '') || '/' : pathname;
  const albumHref = readerPath ? (section === '/' && pathname.endsWith('/') ? `${readerPath}/` : readerPath) : '/';
  const heading = readerPath ? undefined : sectionHeading(pathname);
  const standalone = pathname === '/profil' || pathname === '/anmelden' || /^\/verwaltung(?:\/|$)/.test(pathname);
  const main = useRef<HTMLElement>(null);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    let active = true;
    let last = 0;
    function load() {
      const run = ++last;
      setBusy(true); setFailure('');
      const request = navigator.onLine ? readAlbum(owner) : Promise.reject(new OfflineError());
      void request.then(result=>{
        if (!active || last!==run) return;
        showingCopy.current = false;
        setOffline(false); setData({ ...result, loadedAt: Date.now() }); setBusy(false);
      },async err=>{
        if (!active || last!==run) return;
        const failed = networkFailure(err);
        const copy = failed ? await localCopy(owner).catch(()=>undefined) : undefined;
        if (!active || last!==run) return;
        setOffline(failed);
        if (copy && offlineOwner() === owner) {
          showingCopy.current = true;
          setData({ ...copy.album, loadedAt: copy.savedAt });
        } else {
          showingCopy.current = false;
          setData(undefined);
          setFailure(failed ? 'Keine aktuelle Offline-Kopie verfügbar. Öffne das Album wieder mit Internet.' : errorText(err));
        }
        setBusy(false);
      });
    }
    function foreground() { if (!document.hidden) load(); }
    function deviceChange(event: Event) {
      const change = (event as CustomEvent<OfflineChange>).detail;
      if (!change?.clear || change.owner !== owner) return;
      if (showingCopy.current) { showingCopy.current = false; setData(undefined); }
      load();
    }
    window.addEventListener(offlineEvent, deviceChange);
    const stop = onAlbumChange(load);
    document.addEventListener('visibilitychange', foreground);
    window.addEventListener('online',load);window.addEventListener('offline',load);
    load();
    return () => { active = false; stop(); document.removeEventListener('visibilitychange', foreground); window.removeEventListener('online',load);window.removeEventListener('offline',load); window.removeEventListener(offlineEvent, deviceChange); };
  }, [reload,owner]);
  useEffect(()=>{
    let active=true; let sending=false;
    async function counts() {
      const entries = await queued(owner).catch(()=>[]);
      if (active) setDraftCount(entries.length);
      return entries.length;
    }
    async function sync() {
      if (!active || sending || document.hidden) return;
      sending=true;
      try {
        if (await counts() && navigator.onLine && !appUpdateModalOpen()) {
          await withAppUpdateBlock(() => flushDrafts(owner));
          if (active) setSyncIssue(false);
        }
      } catch { if (active) setSyncIssue(true); }
      finally { sending=false; void counts(); }
    }
    const run=()=>void sync();
    const update=(event: Event)=>{
      if ((event as CustomEvent<OfflineChange>).detail?.owner === owner) run();
    };
    run(); window.addEventListener('online',run); window.addEventListener(offlineEvent,update);
    document.addEventListener('visibilitychange',run);
    const timer=window.setInterval(run,45_000);
    return ()=>{active=false;window.clearInterval(timer);window.removeEventListener('online',run);window.removeEventListener(offlineEvent,update);document.removeEventListener('visibilitychange',run);};
  },[owner]);
  async function logout() {
    if (leaving) return;
    setLeaving(true); setLogoutError('');
    try {
      const drafts = await queued(owner).catch(() => []);
      if (drafts.length && !window.confirm('Noch nicht gespeicherte Scheine liegen in der Warteschlange. Beim Abmelden wird die Gerätekopie mit diesen Einträgen entfernt. Trotzdem abmelden?')) return;
      await signOutAndClearDevice(owner);
      navigate('/anmelden', { replace: true });
    } catch (err) { setLogoutError(errorText(err)); }
    finally { setLeaving(false); }
  }
  const showAdd = !readerPath && Boolean(data) && !(profile.workspace && pathname.startsWith('/verwaltung'));
  return <div className={readerPath ? 'app-shell is-collection-reader' : 'app-shell'}>
    <a className="skip-to-content" href="#inhalt" onClick={event => { event.preventDefault(); main.current?.focus(); }}>Zum Inhalt</a>
    <AlbumHeader showAdd={showAdd} albumHref={albumHref} readerPath={readerPath} section={section} navigationKey={navigationKey}
      mobileAccount={readerPath ? undefined : { profile, leaving, logout: () => void logout() }}>
      {showAdd && <div className="header-desktop-add"><AddEntry /></div>}
      {!readerPath && <AccountMenu key={pathname} profile={profile} avatarValue={session.user.user_metadata?.[avatarMetadataKey]} leaving={leaving} logout={() => void logout()} />}
    </AlbumHeader>
    <main className={`shell-width app-main${section === '/karte' ? ' app-main-atlas' : ''}`} id="inhalt" ref={main} tabIndex={-1}>
      <AppUpdateNotice leaving={leaving} />
      <ErrorMessage text={logoutError} />
      {!readerPath && (offline||draftCount>0) && !(data && pathname === '/') && <div className="offline-status" role="status"><span>{offline?'Offline · Supabase nicht erreichbar':syncIssue?'Synchronisierung offen':'Wird synchronisiert'}</span>{draftCount>0 && <Link to="/profil">{draftCount} {draftCount===1?'Schein':'Scheine'} in der Warteschlange</Link>}</div>}
      {!standalone && pathname !== '/' && pathname !== '/statistik' && failure && <div className="panel content-panel connection-error"><ErrorMessage text={failure} />
        <button className="btn secondary" type="button" onClick={() => setReload(value => value + 1)}>Erneut versuchen</button>
      </div>}
      {!standalone && pathname !== '/' && pathname !== '/statistik' && !data && busy && <p role="status" className="panel content-panel">Dein Album wird geladen …</p>}
      {!data && pathname === '/statistik' && <StatisticsStatus error={!!failure} retry={() => setReload(value => value + 1)} />}
      {data && heading && <h1 className="sr-only">{heading}</h1>}
      {!data && pathname === '/' && <AlbumStatus error={Boolean(failure)} offline={offline} retry={() => setReload(value => value + 1)} />}
      <PhotoRevision.Provider value={data ? (offline ? -(data.revision + 1) : data.revision) : 0}><Routes>
        {data && <>
        <Route path="/" element={<Album countries={groups} onboarded={data.onboarded} photoRefs={data.photoRefs} device={{ offline, draftCount, syncIssue }} />} />
        <Route path="/karte" element={<Atlas countries={groups} />} />
        <Route path="/katalog" element={<Catalog series={data.series} notes={data.notes} />} />
        <Route path="/hinzufuegen" element={<Navigate to="/" replace />} />
        <Route path="/neu" element={<NewNote series={data.series} />} />
        <Route path="/schein/:id" element={offline ? <NeedsInternet /> : <EditNote series={data.series} notes={data.notes} revision={data.revision} />} />
        <Route path="/serie/neu" element={offline ? <NeedsInternet /> : <SeriesForm series={data.series} notes={data.notes} />} />
        <Route path="/serie/:id" element={offline ? <NeedsInternet /> : <EditSeries series={data.series} notes={data.notes} />} />
        <Route path="/motive" element={<MotifSearchRedirect to="/" />} />
        <Route path="/feedback" element={offline ? <NeedsInternet /> : <Feedback />} />
        <Route path="/statistik" element={<Statistics countries={groups} loadedAt={data.loadedAt} photoRefs={data.photoRefs} owner={owner} offline={offline} />} />
        <Route path="/zeitmaschine" element={<TimeMachine series={data.series} notes={data.notes} />} />
        <Route path="/backup" element={<Backup owner={owner} offline={offline} />} />
        <Route path="/papierkorb" element={<AlbumTrash data={data} offline={offline} />} />
        </>}
        <Route path="/anmelden" element={<Navigate to="/" replace />} />
        <Route path="/profil" element={<Profile session={session} profile={profile} refresh={refreshProfile} offline={offline} />} />
        {profile.workspace && !offline && <Route path="/verwaltung/*" element={<Suspense fallback={<p role="status">Wird geladen …</p>}><Admin access={profile.workspace} refresh={refreshProfile} ownId={owner} /></Suspense>} />}
        <Route path="*" element={standalone || data ? <MissingPage /> : null} />
      </Routes></PhotoRevision.Provider>
    </main>
    {!readerPath && <footer className="shell-width footer site-footer"><Link className="btn quiet compact" to="/feedback">Feedback</Link>
      <button className="btn quiet compact" type="button" disabled={busy} onClick={() => setReload(value => value + 1)}>{busy ? 'Wird aktualisiert …' : 'Sammlung aktualisieren'}</button>
    </footer>}
  </div>;
}

export class AppBoundary extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: '' };
  static getDerivedStateFromError(error: unknown) { return { error: errorText(error) }; }
  render() {
    if (this.state.error) return <main className="shell-width app-main"><PageTitle kicker="BANKNOTENALBUM" title="Album konnte nicht geöffnet werden" description="Lade die Seite erneut und melde dich wieder an." />
      <ErrorMessage text={this.state.error} /><button className="btn secondary" onClick={() => window.location.reload()}>Seite neu laden</button></main>;
    return this.props.children;
  }
}
