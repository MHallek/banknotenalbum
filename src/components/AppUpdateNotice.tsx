import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { activateAppUpdate, appUpdateRelease, subscribeToAppUpdate } from '../lib/offline-shell';
import { launchedReleaseNotes, markReleaseNotesOffered, mergeReleaseChanges, pendingReleaseNotes } from '../lib/release-notes';
import type { ReleaseChanges } from '../lib/release-notes';
import { updateBlocked, watchUpdateIdle } from '../lib/app-update-guard';
import './AppUpdateNotice.css';

// Keep edits, crop dialogs and account/backup actions safe: reload only from browsing screens.
const browsing = new Set(['/', '/karte', '/statistik', '/zeitmaschine', '/katalog']);

function Changes({ changes }: { changes: ReleaseChanges }) {
  return <div className="app-update-history" tabIndex={0} role="region" aria-label="Änderungen nach Version">
    {changes.notes.length > 0 && <ul className="app-update-notes">{changes.notes.map((line, i) => <li key={i}>{line}</li>)}</ul>}
    {changes.entries.map(entry => <div className="app-update-release" key={entry.id}>
      <strong>{entry.title}</strong>
      <ul className="app-update-notes">{entry.notes.map((line, i) => <li key={i}>{line}</li>)}</ul>
    </div>)}
  </div>;
}

function RequiredUpdate({ changes, version, busy, onBusyChange }: {
  changes?: ReleaseChanges; version: string; busy: boolean; onBusyChange: (busy: boolean) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const started = useRef(false);
  const [error, setError] = useState('');
  const titleId = useId();
  const helpId = useId();

  useLayoutEffect(() => {
    const node = modal.current;
    if (!node || document.hidden || updateBlocked()) return;
    node.showModal();
    heading.current?.focus({ preventScroll: true });
    return () => { if (node.open) node.close(); };
  }, []);

  async function update() {
    const node = modal.current;
    if (!node?.open || document.hidden || updateBlocked() || busy || started.current) return;
    const url = window.location.href;
    const stillSafe = () => node.isConnected && node.open && window.location.href === url && !document.hidden && !updateBlocked();
    started.current = true;
    let reloading = false;
    onBusyChange(true); setError('');
    try {
      await activateAppUpdate(version);
      if (!stillSafe()) return;
      if (changes) await markReleaseNotesOffered(version, changes.entries.at(-1)?.id);
      if (stillSafe()) {
        window.location.reload();
        reloading = true;
      }
    } catch {
      // A failed activation is not an acknowledgement; leave a retry in place.
      setError('Das Update konnte nicht übernommen werden. Bitte versuche es erneut.');
    } finally {
      if (!reloading) {
        started.current = false;
        onBusyChange(false);
      }
    }
  }

  return <dialog ref={modal} className="app-update app-update-required" data-phase="ready" data-app-update-ui data-app-update-required
    aria-labelledby={titleId} aria-describedby={helpId} onCancel={event => event.preventDefault()}>
    <div className="app-update-copy">
      <h2 id={titleId} ref={heading} tabIndex={-1}>Neue Version verfügbar</h2>
      <p id={helpId}>Aktualisiere das Banknotenalbum, um fortzufahren.</p>
      {changes && <Changes changes={changes} />}
    </div>
    {error && <small className="app-update-error" role="alert">{error}</small>}
    <div className="app-update-actions">
      <button className="btn primary compact" type="button" aria-disabled={busy} onClick={() => void update()}>
        {busy ? 'Wird aktualisiert …' : error ? 'Erneut versuchen' : 'Jetzt aktualisieren'}
      </button>
    </div>
  </dialog>;
}

export function AppUpdateNotice({ leaving }: { leaving: boolean }) {
  const { pathname } = useLocation();
  const allowed = browsing.has(pathname.replace(/\/+$/, '') || '/') && !leaving;
  const release = useSyncExternalStore(subscribeToAppUpdate, appUpdateRelease);
  // During handover the waiting worker can temporarily disappear from the store.
  // Keep the selected release and modal stable until activation/reload is resolved.
  const [activating, setActivating] = useState<typeof release>();
  const offer = activating ?? release;
  const version = offer?.version;
  const [idle, setIdle] = useState(false);
  const mounted = useRef(false);
  const [launched, setLaunched] = useState<Awaited<ReturnType<typeof launchedReleaseNotes>>>();
  const pending = useMemo(() => pendingReleaseNotes(offer), [offer]);
  const combined = useMemo(() => mergeReleaseChanges(launched, pending), [launched, pending]);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useLayoutEffect(() => {
    if (!allowed) { setIdle(false); return; }
    return watchUpdateIdle(setIdle);
  }, [allowed]);

  useEffect(() => {
    if (!allowed || !idle || version) return;
    let active = true;
    const canShow = () => active && !document.hidden && !updateBlocked() && !appUpdateRelease();
    if (canShow()) void launchedReleaseNotes(canShow).then(result => { if (mounted.current && result) setLaunched(result); });
    return () => { active = false; };
  }, [allowed, idle, version]);

  if (!allowed || !idle) return null;
  if (version) return <RequiredUpdate key={version} changes={combined} version={version} busy={Boolean(activating)}
    onBusyChange={busy => setActivating(busy ? offer : undefined)} />;
  if (!launched) return null;
  return <aside className="app-update" data-phase="installed" data-app-update-ui aria-label="Was ist neu?">
    <div className="app-update-copy" role="status">
      <strong>Banknotenalbum aktualisiert</strong>
      <Changes changes={launched} />
    </div>
    <div className="app-update-actions">
      <button className="btn secondary compact" type="button" onClick={() => setLaunched(undefined)}>Alles klar</button>
    </div>
  </aside>;
}
