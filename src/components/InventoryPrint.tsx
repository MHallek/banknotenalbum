import { useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { Snapshot } from '../lib/model';
import { compareDecimals, de, formatEur } from '../lib/model';
import { PhotoImage } from './ui';

export function InventoryPrint({ snapshot, close }: { snapshot: Snapshot; close: ()=>void }) {
  const paper=useRef<HTMLElement>(null);
  const [working,setWorking]=useState(false);
  const [error,setError]=useState('');
  const series=[...snapshot.series].sort((a,b)=>de.compare(a.country,b.country)||de.compare(a.currency,b.currency)||de.compare(a.name,b.name));
  const photoMap=new Map(snapshot.photos.map(p=>[p.noteId,p]));
  const activeNotes=snapshot.notes.filter(n=>!n.deletedAt);
  const noteMap=new Map<string,typeof activeNotes>();
  for (const note of activeNotes) {
    const rows=noteMap.get(note.seriesId) ?? [];
    rows.push(note);noteMap.set(note.seriesId,rows);
  }
  async function print() {
    const node=paper.current; if (!node) return;
    setWorking(true);setError('');
    let timeout=0;
    try {
      await Promise.race([
        Promise.all([...node.querySelectorAll('img')].map(img=>img.decode())).then(()=>undefined),
        new Promise<void>((_,reject)=>{timeout=window.setTimeout(()=>reject(new Error()),7000);}),
      ]);
      if (!node.isConnected) return;
      window.print();
    } catch { setError('Mindestens ein Foto konnte nicht für den Druck geladen werden. Öffne die Vorschau erneut.'); }
    finally { window.clearTimeout(timeout);setWorking(false); }
  }
  return <section className="panel content-panel" aria-label="Druckvorschau">
    <div className="backup-toolbar"><h2>Inventarliste · Vorschau</h2><button type="button" className="btn primary compact" disabled={working} onClick={()=>void print()}>Drucken / als PDF speichern</button>
      <button type="button" className="btn quiet compact" disabled={working} onClick={close}>Schließen</button></div>
    <p className="muted">Die PDF-Datei entsteht im Druckdialog deines Browsers. Fotos und Werte werden nicht an einen Druckdienst übertragen.</p>
    {error && <p role="alert">{error}</p>}
    <div className="inventory-preview">
      <InventoryPaper snapshot={snapshot} paper={paper} bySeries={noteMap} series={series} photoMap={photoMap} />
    </div>
  </section>;
}
function InventoryPaper({ paper, snapshot, bySeries, series, photoMap }: {
  paper: RefObject<HTMLElement|null>; snapshot: Snapshot; bySeries: Map<string,Snapshot['notes']>;
  series: Snapshot['series']; photoMap: Map<string,Snapshot['photos'][number]>;
}) {
  return <article ref={paper} className="inventory-paper">
    <h1>Banknotenalbum · Inventarliste</h1>
    <p>{new Date().toLocaleDateString('de-DE')} · {snapshot.notes.filter(n=>!n.deletedAt).length} Scheine · {series.length} Serien · Werte manuell geschätzt</p>
    {series.map(s=>{
      const notes=[...(bySeries.get(s.id)??[])].sort((a,b)=>compareDecimals(a.denomination,b.denomination));
      const have=new Set(notes.map(n=>n.denomination));
      const missing=s.expected.filter(d=>!have.has(d));
      const priced=notes.filter(n=>n.eurCents!==undefined);
      return <section key={s.id}>
        <h2>{s.country} · {s.currency} · {s.name}</h2>
        <p>{notes.length} Scheine · {s.expected.length?`${s.expected.length-missing.length} / ${s.expected.length} im Sammelziel`:'Kein Sammelziel'} · Schätzwert: {priced.length?formatEur(priced.reduce((sum,n)=>sum+BigInt(n.eurCents??0),0n)):'nicht eingetragen'}</p>
        {!!missing.length && <p><strong>Fehlt:</strong> {missing.map(d=>d.replace('.',',')).join(', ')}</p>}
        {notes.map(n=>{
          const photos=photoMap.get(n.id);
          return <div className="inventory-row" key={n.id}>
            <div><strong>{n.denomination.replace('.',',')} {s.currency}</strong>{n.year?` · ${n.year}`:''}<br/>{n.eurCents===undefined?'Ohne Schätzwert':formatEur(n.eurCents)}</div>
            <div className="inventory-photos">{photos?.front&&<PhotoImage blob={photos.front} alt="Vorderseite"/>}{photos?.back&&<PhotoImage blob={photos.back} alt="Rückseite"/>}</div>
          </div>;
        })}
      </section>;
    })}
  </article>;
}
