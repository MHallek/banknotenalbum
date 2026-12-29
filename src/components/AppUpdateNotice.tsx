import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { activateAppUpdate, appUpdateRelease, subscribeToAppUpdate } from '../lib/offline-shell';
import { launchedReleaseNotes, markReleaseNotesOffered, pendingReleaseNotes } from '../lib/release-notes';
import type { ReleaseChanges } from '../lib/release-notes';
import './AppUpdateNotice.css';

// Keep edits, crop dialogs and account/backup actions safe: reload only from browsing screens.
const browsing = new Set(['/', '/karte', '/statistik', '/zeitmaschine', '/motive', '/ausgaben', '/katalog']);

function Changes({ changes }: { changes: ReleaseChanges }) {
  if (!changes.entries.length) return <ul className="app-update-notes" aria-label="Was ist neu?">
    {changes.notes.map((line, i) => <li key={i}>{line}</li>)}
  </ul>;
  return <div className="app-update-history" tabIndex={0} role="region" aria-label="Änderungen nach Version">
    {changes.entries.map(entry => <div className="app-update-release" key={entry.id}>
      <strong>{entry.title}</strong>
      <ul className="app-update-notes">{entry.notes.map((line, i) => <li key={i}>{line}</li>)}</ul>
    </div>)}
  </div>;
}

export function AppUpdateNotice({ leaving }: { leaving: boolean }) {
  const { pathname } = useLocation();
  const allowed = browsing.has(pathname) && !leaving;
  const release = useSyncExternalStore(subscribeToAppUpdate, appUpdateRelease);
  const version = release?.version;
  const [dismissed, setDismissed] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const button = useRef<HTMLButtonElement>(null);

  const banner = useRef<HTMLElement>(null);
  const [launched, setLaunched] = useState<Awaited<ReturnType<typeof launchedReleaseNotes>>>();
  const closedLaunch = useRef(false);
  const pending = useMemo(() => pendingReleaseNotes(release), [release]);
  const showPending = Boolean(version && version !== dismissed && !launched);

  useEffect(() => {
    if (!allowed) return;
    let alive = true;
    function check() {
      if (!document.hidden) void launchedReleaseNotes().then(result => { if (alive && !closedLaunch.current) setLaunched(result); });
    }
    check();
    document.addEventListener('visibilitychange', check);
    return () => { alive = false; document.removeEventListener('visibilitychange', check); };
  }, [allowed]);

  useEffect(() => {
    const element = banner.current;
    if (!element || !version || !showPending || !pending || !('IntersectionObserver' in window)) return;
    let visible = false;
    const list = element.querySelector('.app-update-history');
    function mark() {
      // Do not treat partially visible, scrollable histories as fully displayed.
      if (version && visible && !document.hidden && (!list || list.scrollHeight <= list.clientHeight + 1)) void markReleaseNotesOffered(version);
    }
    const observer = new IntersectionObserver(([entry]) => { visible = Boolean(entry?.isIntersecting && entry.intersectionRatio >= .99); mark(); }, { threshold: .99 });
    observer.observe(element);
    document.addEventListener('visibilitychange', mark);
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', mark); };
  }, [version, showPending, pending]);

  if (launched && allowed) return <aside className="app-update" aria-label="Was ist neu?">
    <div className="app-update-copy" role="status"><strong>Banknotenalbum aktualisiert</strong>
      <Changes changes={launched} />
    </div>
    <div className="app-update-actions"><button className="btn secondary compact" type="button" onClick={() => { closedLaunch.current = true; setLaunched(undefined); }}>Alles klar</button></div>
  </aside>;
  if (!version || version === dismissed) return null;
  function safe() { return !document.querySelector('dialog[open], [data-app-update-block]'); }
  async function update() {
    if (!version || busy || !allowed) return;
    if (!safe()) { setError('Schließe den offenen Dialog oder warte, bis der Vorgang fertig ist.'); return; }
    const currentUrl = location.href;
    const originButton = button.current;
    setBusy(true); setError('');
    try {
      await activateAppUpdate(version);
      if (pending) await markReleaseNotesOffered(version, pending.entries.at(-1)?.id);
      // Only reload the tab in which the button was pressed. Recheck after the async activation.
      if (location.href === currentUrl && originButton?.isConnected && safe()) location.reload();
      else setError('Die neue Version ist bereit. Lade sie, sobald du mit deiner aktuellen Aktion fertig bist.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Das Update konnte nicht geladen werden.');
    } finally { setBusy(false); }
  }

  return <aside ref={banner} className="app-update" aria-label="App-Update">
    <div className="app-update-copy" role="status">
      <strong>Neue Version verfügbar</strong>
      {pending && <Changes changes={pending} />}
      {!allowed && <small>Beende zuerst deine Aktion und wechsle ins Album.</small>}
    </div>
    <div className="app-update-actions">
      <button className="btn quiet compact" type="button" disabled={busy} onClick={() => { setError(''); setDismissed(version); }}>Später</button>
      <button ref={button} className="btn primary compact" type="button" disabled={busy || !allowed} onClick={() => void update()}>{busy ? 'Wird aktualisiert …' : 'Jetzt aktualisieren'}</button>
    </div>
    {error && <small className="app-update-error" role="status">{error}</small>}
  </aside>;
}
