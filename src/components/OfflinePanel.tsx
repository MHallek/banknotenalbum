import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { downloadOfflineCopy, errorText, flushDrafts } from '../lib/db';
import { bindOffline, localCopy, offlineEvent, queued, removeDraft, removeLocal } from '../lib/offline-store';
import type { Draft } from '../lib/offline-store';
import { waitForOfflineShell } from '../lib/offline-shell';
import { ErrorMessage } from './ui';

export function OfflinePanel({ owner, offline }: { owner: string; offline: boolean }) {
  const [saved, setSaved] = useState<number>();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  useEffect(()=>{
    let alive = true;
    let version = 0;
    const refresh = () => {
      const current = ++version;
      void Promise.all([localCopy(owner, false), queued(owner)]).then(([copy, items]) => {
        if (alive && current === version) { setSaved(copy?.savedAt); setDrafts(items); }
      }).catch(() => { if (alive && current === version) setError('Der Gerätespeicher ist gerade nicht verfügbar.'); });
    };
    refresh(); window.addEventListener(offlineEvent,refresh);
    return ()=>{alive=false;window.removeEventListener(offlineEvent,refresh);};
  },[owner]);
  async function action(task:()=>Promise<void>) {
    setWorking(true);setError('');
    try { await task(); } catch (err) { setError(errorText(err)); }
    finally { setWorking(false); }
  }
  const [params] = useSearchParams();
  const queueLink = params.get('bereich') === 'warteschlange';
  const queue = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!queueLink) return;
    const frame = requestAnimationFrame(() => {
      queue.current?.focus({ preventScroll: true }); queue.current?.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [queueLink]);
  const stamp = saved ? new Date(saved).toLocaleString('de-DE') : '';
  return <section className="panel content-panel offline-panel" aria-labelledby="offline-title">
    <h2 id="offline-title">Auf diesem Gerät</h2>
    <p className="muted">Halte eine Kopie deiner Sammlung mit Fotos für unterwegs bereit. Nutze das nur auf einem privaten Gerät. Mit einer noch gültigen Sitzung kannst du ohne Netz lesen und neue Scheine vormerken. Ist die Sitzung beim Neustart abgelaufen, melde dich zuerst wieder online an.</p>
    {stamp && <p>Letzte Offline-Kopie: <strong>{stamp}</strong></p>}
    <div className="offline-actions">
      <button className="btn secondary compact" type="button" disabled={working||offline} onClick={()=>void action(async()=>{
        if (!saved && !window.confirm('Sammlung und Fotos unverschlüsselt in diesem Browser speichern?')) return;
        await waitForOfflineShell();
        bindOffline(owner); await downloadOfflineCopy(owner);
      })}>{working?'Bitte warten …':saved?'Kopie aktualisieren':'Offline speichern'}</button>
      {saved && <button className="btn quiet compact" disabled={working} type="button" onClick={()=>void action(async()=>{
        if (drafts.length && !window.confirm('Auch alle ungesendeten Scheine auf diesem Gerät verwerfen?')) return;
        await removeLocal(owner);
      })}>Kopie entfernen</button>}
    </div>
    {queueLink && <h3 ref={queue} tabIndex={-1}>Warteschlange</h3>}
    {queueLink && drafts.length === 0 && <p className="muted">Keine vorgemerkten Scheine in der Warteschlange.</p>}
    {drafts.length>0 && <details open><summary>Warteschlange · {drafts.length} {drafts.length===1?'Schein':'Scheine'}</summary>
      <p className="muted">Nicht in Supabase gespeichert. Lass die App zur Synchronisierung mit Netz geöffnet. Wenn eine Zielserie nicht mehr passt, bleibt dein Eintrag hier.</p>
      <button className="btn secondary compact" type="button" disabled={working||offline} onClick={()=>void action(()=>flushDrafts(owner))}>Jetzt synchronisieren</button>
      <ul className="offline-queue">{drafts.map(draft=><li key={draft.id}><span>{draft.label}</span><button type="button" className="btn quiet compact" disabled={working} title="Diesen lokalen Eintrag verwerfen" onClick={()=>void action(async()=>{
        if (window.confirm('Diesen Schein aus der Warteschlange entfernen? Falls die Übertragung schon begonnen hat, prüfe danach deine Sammlung.')) await removeDraft(owner,draft.id);
      })}>Verwerfen</button></li>)}</ul>
    </details>}
    <ErrorMessage text={error}/>
  </section>;
}
