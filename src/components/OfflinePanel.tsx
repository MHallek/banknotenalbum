import { useEffect, useState } from 'react';
import { downloadOfflineCopy, errorText, flushDrafts } from '../lib/db';
import { bindOffline, localCopy, offlineEvent, queued, removeDraft, removeLocal } from '../lib/offline-store';
import type { Draft } from '../lib/offline-store';
import { ErrorMessage } from './ui';

export function OfflinePanel({ owner, offline }: { owner: string; offline: boolean }) {
  const [saved, setSaved] = useState<number>();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  useEffect(()=>{
    let alive=true;
    const refresh=()=>void Promise.all([localCopy(owner,false),queued(owner)]).then(([copy,items])=>{
      if (alive) { setSaved(copy?.savedAt); setDrafts(items); }
    }).catch(()=>{ if (alive) setError('Dieser Browser stellt keinen lokalen Speicher bereit.'); });
    refresh(); window.addEventListener(offlineEvent,refresh);
    return ()=>{alive=false;window.removeEventListener(offlineEvent,refresh);};
  },[owner]);
  async function action(task:()=>Promise<void>) {
    setWorking(true);setError('');
    try { await task(); } catch (err) { setError(errorText(err)); }
    finally { setWorking(false); }
  }
  const stamp = saved ? new Date(saved).toLocaleString('de-DE') : '';
  return <section className="panel content-panel offline-panel" aria-labelledby="offline-title">
    <h2 id="offline-title">Auf diesem Gerät</h2>
    <p className="muted">Halte eine Kopie deiner Sammlung mit Fotos für unterwegs bereit. Nutze das nur auf einem privaten Gerät. Ohne Netz bleiben bestehende Einträge lesbar. Neue Scheine werden später synchronisiert.</p>
    {stamp && <p>Letzte Offline-Kopie: <strong>{stamp}</strong></p>}
    <div className="offline-actions">
      <button className="btn secondary compact" type="button" disabled={working||offline} onClick={()=>void action(async()=>{
        if (!saved && !window.confirm('Sammlung und Fotos unverschlüsselt in diesem Browser speichern?')) return;
        if (!('serviceWorker' in navigator)) throw new Error('Offline-Start wird von diesem Browser nicht unterstützt.');
        let timer=0;
        try {
          await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>{timer=window.setTimeout(()=>reject(new Error('Öffne die veröffentlichte App online oder teste den Build mit npm run preview.')),5000);})]);
        } finally { window.clearTimeout(timer); }
        bindOffline(owner); await downloadOfflineCopy(owner);
      })}>{working?'Bitte warten …':saved?'Kopie aktualisieren':'Offline speichern'}</button>
      {saved && <button className="btn quiet compact" disabled={working} type="button" onClick={()=>void action(async()=>{
        if (drafts.length && !window.confirm('Auch alle ungesendeten Scheine auf diesem Gerät verwerfen?')) return;
        await removeLocal(owner);
      })}>Kopie entfernen</button>}
    </div>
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
