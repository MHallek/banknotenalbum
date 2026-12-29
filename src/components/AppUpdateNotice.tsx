import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { activateAppUpdate, appUpdateRelease, subscribeToAppUpdate } from '../lib/offline-shell';
import { launchedReleaseNotes, markReleaseNotesOffered, mergeReleaseChanges, pendingReleaseNotes } from '../lib/release-notes';
import type { ReleaseChanges } from '../lib/release-notes';
import './AppUpdateNotice.css';

// Keep edits, crop dialogs and account/backup actions safe: reload only from browsing screens.
const browsing = new Set(['/', '/karte', '/statistik', '/zeitmaschine', '/motive', '/ausgaben', '/katalog']);

function Changes({ changes }: { changes: ReleaseChanges }) {
  return <div className="app-update-history" tabIndex={0} role="region" aria-label="Änderungen nach Version">
    {changes.notes.length > 0 && <ul className="app-update-notes">{changes.notes.map((line, i) => <li key={i}>{line}</li>)}</ul>}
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
  const pending = useMemo(() => pendingReleaseNotes(release), [release]);
  const showPending = Boolean(version && version !== dismissed);
  const combined = useMemo(() => mergeReleaseChanges(launched, pending), [launched, pending]);

  useEffect(() => {
    if (!allowed || showPending) return;
    let alive = true;
    function canShow() {
      const candidate = appUpdateRelease()?.version;
      return alive && !document.hidden && (!candidate || candidate === dismissed);
    }
    function check() {
      if (canShow()) void launchedReleaseNotes(canShow).then(result => { if (alive && result) setLaunched(result); });
    }
    check();
    document.addEventListener('visibilitychange', check);
    return () => { alive = false; document.removeEventListener('visibilitychange', check); };
  }, [allowed, showPending, dismissed]);

  useEffect(() => {
    const list = banner.current?.querySelector('.app-update-history');
    if (!list || !version || !showPending || !pending || !('IntersectionObserver' in window)) return;
    // A scrollable history is not automatically marked read; clicking Update
    // acknowledges the whole list. For a fully visible list, also cover silent installs.
    const build = version;
    let visible = false;
    const through = pending.entries.at(-1)?.id;
    function mark() {
      if (visible && !document.hidden && list && list.scrollHeight <= list.clientHeight + 1) void markReleaseNotesOffered(build, through);
    }
    const observer = new IntersectionObserver(([entry]) => { visible = Boolean(entry?.isIntersecting && entry.intersectionRatio >= .99); mark(); }, { threshold: .99 });
    observer.observe(list);
    document.addEventListener('visibilitychange', mark);
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', mark); };
  }, [version, showPending, pending]);

  if (!showPending) {
    if (!launched || !allowed) return null;
    return <aside className="app-update" data-phase="installed" aria-label="Was ist neu?">
      <div className="app-update-copy" role="status">
        <strong>Banknotenalbum aktualisiert</strong>
        <Changes changes={launched} />
      </div>
      <div className="app-update-actions">
        <button className="btn secondary compact" type="button" onClick={() => setLaunched(undefined)}>Alles klar</button>
      </div>
    </aside>;
  }

  function safe() { return !document.querySelector('dialog[open], [data-app-update-block]'); }
  async function update() {
    if (!version || busy || !allowed) return;
    if (!safe()) { setError('Schließe den offenen Dialog oder warte, bis der Vorgang fertig ist.'); return; }
    const currentUrl = location.href;
    const originButton = button.current;
    setBusy(true); setError('');
    try {
      await activateAppUpdate(version);
      if (combined) await markReleaseNotesOffered(version, combined.entries.at(-1)?.id);
      // Only reload the tab in which the button was pressed. Recheck after the async activation.
      if (location.href === currentUrl && originButton?.isConnected && safe()) location.reload();
      else setError('Die neue Version ist bereit. Lade sie, sobald du mit deiner aktuellen Aktion fertig bist.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Das Update konnte nicht geladen werden.');
    } finally { setBusy(false); }
  }

  return <aside ref={banner} className="app-update" data-phase="ready" aria-label="App-Update">
    <div className="app-update-copy" role="status">
      <strong>Neue Version verfügbar</strong>
      {combined && <Changes changes={combined} />}
      {!allowed && <small>Beende zuerst deine Aktion und wechsle ins Album.</small>}
    </div>
    <div className="app-update-actions">
      <button className="btn quiet compact" type="button" disabled={busy} onClick={() => { setError(''); setDismissed(version); setLaunched(undefined); }}>Später</button>
      <button ref={button} className="btn primary compact" type="button" disabled={busy || !allowed} onClick={() => void update()}>{busy ? 'Wird aktualisiert …' : 'Jetzt aktualisieren'}</button>
    </div>
    {error && <small className="app-update-error" role="status">{error}</small>}
  </aside>;
}
