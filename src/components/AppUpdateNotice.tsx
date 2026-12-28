import { useRef, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { activateAppUpdate, appUpdateRelease, subscribeToAppUpdate } from '../lib/offline-shell';
import './AppUpdateNotice.css';

// Keep edits, crop dialogs and account/backup actions safe: reload only from browsing screens.
const browsing = new Set(['/', '/karte', '/statistik', '/zeitmaschine', '/motive', '/ausgaben']);

export function AppUpdateNotice({ leaving }: { leaving: boolean }) {
  const { pathname } = useLocation();
  const allowed = browsing.has(pathname) && !leaving;
  const release = useSyncExternalStore(subscribeToAppUpdate, appUpdateRelease);
  const version = release?.version;
  const [dismissed, setDismissed] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const button = useRef<HTMLButtonElement>(null);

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
      // Only reload the tab in which the button was pressed. Recheck after the async activation.
      if (location.href === currentUrl && originButton?.isConnected && safe()) location.reload();
      else setError('Die neue Version ist bereit. Lade sie, sobald du mit deiner aktuellen Aktion fertig bist.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Das Update konnte nicht geladen werden.');
    } finally { setBusy(false); }
  }

  return <aside className="app-update" aria-label="App-Update">
    <div className="app-update-copy" role="status">
      <strong>Neue Version verfügbar</strong>
      {release && release.notes.length > 0 && <ul className="app-update-notes" aria-label="Was ist neu?">
        {release.notes.map((line, i) => <li key={i}>{line}</li>)}
      </ul>}
      {!allowed && <small>Beende zuerst deine Aktion und wechsle ins Album.</small>}
    </div>
    <div className="app-update-actions">
      <button className="btn quiet compact" type="button" disabled={busy} onClick={() => { setError(''); setDismissed(version); }}>Später</button>
      <button ref={button} className="btn primary compact" type="button" disabled={busy || !allowed} onClick={() => void update()}>{busy ? 'Wird aktualisiert …' : 'Jetzt aktualisieren'}</button>
    </div>
    {error && <small className="app-update-error" role="status">{error}</small>}
  </aside>;
}
