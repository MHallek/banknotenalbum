import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { BACKUP_LIMIT, downloadBackup, encodeBackup, readBackupFile } from '../lib/backup';
import { decryptBackup, encryptBackup, encryptedFile } from '../lib/backup-crypto';
import { buildMerge, defaultSelection, inspectMerge } from '../lib/backup-merge';
import type { MergeSelection, MergeSeries } from '../lib/backup-merge';
import { errorText, mergeSnapshot, readAlbum, readSnapshot } from '../lib/db';
import type { AlbumData } from '../lib/db';
import { inventoryCsv } from '../lib/inventory-export';
import type { Snapshot } from '../lib/model';
import { ErrorMessage, Field, Icon } from './ui';
import { InventoryPrint } from './InventoryPrint';
import './AlbumTools.css';

type Preview={snapshot:Snapshot;name:string;current:AlbumData;groups:MergeSeries[]};
function currentRows(cur:AlbumData) { return {series:cur.series,notes:[...cur.notes,...cur.trash]}; }
export function Backup({ owner, offline }: { owner: string; offline: boolean }) {
  const [pending,setPending]=useState<Preview>();
  const [selection,setSelection]=useState<MergeSelection>({series:new Set(),notes:new Set()});
  const [secretFile,setSecretFile]=useState<File>();
  const [print,setPrint]=useState<Snapshot>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  async function action(task:()=>Promise<void>) {
    if (busy || offline) return;
    setBusy(true);setError('');setNotice('');
    try { await task(); } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  async function prepare(file:File) {
    const snapshot=await readBackupFile(file);
    const current=await readAlbum();
    const groups=inspectMerge(snapshot,currentRows(current));
    setSelection(defaultSelection(groups)); setPending({snapshot,name:file.name,current,groups});
    setSecretFile(undefined);
  }
  async function choose(event:ChangeEvent<HTMLInputElement>) {
    const file=event.currentTarget.files?.[0];event.currentTarget.value='';if (!file) return;
    setPending(undefined);setSecretFile(undefined);
    await action(async()=>{ if (await encryptedFile(file)) setSecretFile(file); else await prepare(file); });
  }
  async function decrypt(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if (!secretFile) return;
    const form=event.currentTarget;const passphrase=String(new FormData(form).get('passphrase')??'');form.reset();
    await action(async()=>{
      const plain=await decryptBackup(secretFile,passphrase,BACKUP_LIMIT);
      await prepare(new File([plain],secretFile.name,{type:'application/json'}));
    });
  }
  async function secureExport(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=event.currentTarget;const data=new FormData(form);
    const key=String(data.get('key')??''); const again=String(data.get('repeat')??'');form.reset();
    await action(async()=>{
      if (key!==again) throw new Error('Die beiden Passphrasen stimmen nicht überein.');
      if (key.length<16) throw new Error('Wähle eine Passphrase mit mindestens 16 Zeichen.');
      downloadBackup(await encryptBackup(await encodeBackup(await readSnapshot()),key),'bna');
      setNotice('Verschlüsseltes Backup wird heruntergeladen. Bewahre die Passphrase getrennt auf.');
    });
  }
  function toggle(kind:'series'|'notes',id:string,value:boolean) {
    setSelection(prev=>{const next=new Set(prev[kind]);if(value)next.add(id);else next.delete(id);return {...prev,[kind]:next};});
  }
  function group(row:MergeSeries,add:boolean) {
    setSelection(prev=>{
      const next={series:new Set(prev.series),notes:new Set(prev.notes)};
      if(add&&!row.existing)next.series.add(row.source.id);else next.series.delete(row.source.id);
      for(const n of row.notes) { if(add&&!n.conflict)next.notes.add(n.source.id);else next.notes.delete(n.source.id); }
      return next;
    });
  }
  async function restore() {
    if (!pending) return;
    await action(async()=>{
      const batch=buildMerge(pending.snapshot,currentRows(pending.current),pending.groups,selection);
      if (!batch.series.length&&!batch.notes.length) return;
      await mergeSnapshot(batch,pending.current.revision,owner);
      setPending(undefined);setNotice(`${batch.series.length} neue Serien · ${batch.notes.length} Scheine übernommen. Dein bisheriger Bestand wurde nicht überschrieben.`);
    });
  }
  return <div className="backup-tools">
    {offline && <p className="inline-message">Für einen vollständigen Export, Druck oder Import brauchst du eine Verbindung zu Supabase.</p>}
    <div className="fields-grid backup-grid">
      <section className="panel content-panel">
        <h2><Icon name="download" size={20}/> Export &amp; Druck</h2>
        <p className="muted">JSON sichert auch Fotos und Papierkorb. CSV und Druck zeigen den aktiven Bestand.</p>
        <div className="backup-toolbar">
          <button className="btn primary compact" type="button" disabled={busy||offline} onClick={()=>void action(async()=>{ downloadBackup(await encodeBackup(await readSnapshot()));setNotice('JSON-Download gestartet.'); })}>JSON</button>
          <button className="btn secondary compact" type="button" disabled={busy||offline} onClick={()=>void action(async()=>{
            const {series,notes}=await readAlbum();downloadBackup(new Blob([inventoryCsv(series,notes)],{type:'text/csv;charset=utf-8'}),'csv');setNotice('CSV-Download gestartet.');
          })}>CSV für Excel</button>
          <button className="btn secondary compact" type="button" disabled={busy||offline} onClick={()=>void action(async()=>setPrint(await readSnapshot()))}>Inventarliste / PDF</button>
        </div>
        <details><summary>Backup verschlüsseln</summary>
          <p className="muted">Passphrase nur für diese Datei. Ohne sie ist das Backup nicht wiederherstellbar.</p>
          <form className="account-form" onSubmit={secureExport}><fieldset disabled={busy||offline}>
            <Field label="Backup-Passphrase"><input name="key" type="password" autoComplete="new-password" minLength={16} maxLength={512} required/></Field>
            <Field label="Passphrase wiederholen"><input name="repeat" type="password" autoComplete="new-password" minLength={16} maxLength={512} required/></Field>
            <button className="btn secondary compact">Verschlüsselt herunterladen</button>
          </fieldset></form>
        </details>
      </section>
      <section className="panel content-panel">
        <h2><Icon name="upload" size={20}/> Backup zusammenführen</h2>
        <p className="muted">Wähle einzelne Scheine oder ganze Serien. Bestehende Einträge werden nicht ersetzt.</p>
        <label className="btn secondary compact file-button">Backup wählen
          <input type="file" className="sr-only" accept=".json,.bna,application/json,application/octet-stream" aria-label="Backup auswählen" disabled={busy||offline} onChange={choose}/>
        </label>
        {secretFile&&<form className="account-form" onSubmit={decrypt}><fieldset disabled={busy||offline}>
          <Field label="Backup-Passphrase"><input type="password" name="passphrase" maxLength={512} required autoComplete="off"/></Field>
          <div className="backup-toolbar"><button className="btn primary compact">Entschlüsseln</button><button type="button" className="btn quiet compact" onClick={()=>setSecretFile(undefined)}>Abbrechen</button></div>
        </fieldset></form>}
      </section>
    </div>
    {busy && <p className="inline-message" role="status">Wird verarbeitet …</p>}
    <ErrorMessage text={error}/>{notice&&<p className="inline-message" role="status">{notice}</p>}
    {pending && <section className="panel content-panel merge-preview" aria-label="Importvorschau">
      <div className="backup-toolbar"><h2>Importvorschau</h2><button type="button" className="btn quiet compact" disabled={busy} onClick={()=>setSelection(defaultSelection(pending.groups))}>Konfliktfreie auswählen</button><button type="button" className="btn quiet compact" disabled={busy} onClick={()=>setSelection({series:new Set(),notes:new Set()})}>Auswahl leeren</button></div>
      <p className="break-words"><strong>{pending.name}</strong> · {pending.groups.length} Serien · {pending.snapshot.notes.length} Scheine</p>
      <p className="muted">Gleiche Kennungen und mögliche Dubletten sind abgewählt. Du kannst ein solches Exemplar ausdrücklich als Kopie übernehmen. Persönliche Ziele vorhandener Serien bleiben unverändert.</p>
      <div className="merge-groups">{pending.groups.map(row=><details key={row.source.id}>
        <summary>{row.source.country} · {row.source.currency} · {row.source.name} <small>{row.notes.filter(n=>selection.notes.has(n.source.id)).length}/{row.notes.length} Scheine · {row.existing?'Serie vorhanden':selection.series.has(row.source.id)?'Serie ausgewählt':'Neue Serie'}{row.notes.some(n=>n.conflict)?' · Konflikte':''}</small></summary>
        <fieldset disabled={busy||offline}>
          {row.changed&&<p>Anderes Sammelziel oder anderer Archivstand in der Datei. Deine aktuelle Serie bleibt unverändert.</p>}
          {row.collision&&!row.existing&&<p>Diese Serien-ID ist schon belegt. Die neue Serie erhält eine andere ID.</p>}
          <div className="backup-toolbar">
            {!row.existing&&<label><input type="checkbox" checked={selection.series.has(row.source.id)} onChange={e=>toggle('series',row.source.id,e.target.checked)}/> Serie übernehmen</label>}
            {row.notes.length>0&&<><button type="button" className="btn quiet compact" onClick={()=>group(row,true)}>Konfliktfreie Scheine wählen</button><button type="button" className="btn quiet compact" onClick={()=>group(row,false)}>Abwählen</button></>}
          </div>
          <ul>{row.notes.map(n=><li key={n.source.id}><label><input type="checkbox" checked={selection.notes.has(n.source.id)} onChange={e=>toggle('notes',n.source.id,e.target.checked)}/><span>{n.source.denomination.replace('.',',')} {row.source.currency}{n.source.year?` · ${n.source.year}`:''}{n.source.serial?` · ${n.source.serial}`:''}{n.source.deletedAt?' · Papierkorb':''}
            {n.conflict&&<small> {n.conflict==='id'?'Schein-ID vorhanden':'Mögliche Dublette: gleiche Seriennummer, Serie und Nennwert'} · Als Kopie übernehmen</small>}</span></label></li>)}</ul>
        </fieldset>
      </details>)}</div>
      <div className="backup-toolbar"><button type="button" className="btn primary" disabled={busy||offline||(!selection.series.size&&!selection.notes.size)} onClick={()=>void restore()}>Auswahl übernehmen</button><button type="button" className="btn quiet" disabled={busy} onClick={()=>setPending(undefined)}>Abbrechen</button></div>
    </section>}
    {print&&<InventoryPrint snapshot={print} close={()=>setPrint(undefined)}/>}
  </div>;
}
