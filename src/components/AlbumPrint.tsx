import { useEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { readPhotos } from '../lib/db';
import { formatDenomination } from '../lib/model';
import type { PhotoRef } from '../lib/collection-tools';
import type { AlbumCountry } from './album-view';
import { Icon } from './ui';
import './AlbumTools.css';

type Images = Map<string, { front?: string; back?: string }>;
type Paper = { countries: AlbumCountry[]; filterLabels: string[]; images: Images };

function decode(url: string, signal: AbortSignal) {
  const image = new Image();
  return new Promise<void>((resolve, reject) => {
    function clear() { signal.removeEventListener('abort', stop); }
    function stop() { clear(); image.removeAttribute('src'); reject(new Error('Bildvorschau abgebrochen')); }
    if (signal.aborted) { stop(); return; }
    signal.addEventListener('abort', stop, { once: true });
    image.src = url;
    void image.decode().then(() => { clear(); resolve(); }, error => { clear(); reject(error); });
  });
}

export function AlbumPrint({ countries, filterLabels, photoRefs, viewer }: {
  countries: AlbumCountry[]; filterLabels: string[]; photoRefs?: readonly PhotoRef[]; viewer?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [paper, setPaper] = useState<Paper>();
  const job = useRef<{ controller: AbortController; urls: string[] } | null>(null);
  useEffect(() => {
    function done() {
      const current = job.current;
      if (!current || !document.querySelector('.album-print-paper')) return;
      job.current = null;
      current.urls.forEach(url => URL.revokeObjectURL(url));
      setPaper(undefined); setBusy(false);
    }
    window.addEventListener('afterprint', done);
    return () => {
      window.removeEventListener('afterprint', done);
      const current = job.current; job.current = null;
      current?.controller.abort(); current?.urls.forEach(url => URL.revokeObjectURL(url));
    };
  }, []);
  async function printView() {
    if (job.current || !countries.length) return;
    const current = { controller: new AbortController(), urls: [] as string[] };
    job.current = current;
    const signal = current.controller.signal;
    const images: Images = new Map();
    const known = photoRefs ? new Map<string, Set<PhotoRef['side']>>() : undefined;
    for (const reference of photoRefs ?? []) {
      const sides = known?.get(reference.note_id) ?? new Set<PhotoRef['side']>();
      sides.add(reference.side); known?.set(reference.note_id, sides);
    }
    const items = countries.flatMap(row => row.currencies.flatMap(currency => currency.series.flatMap(series => series.owned)))
      .filter(note => !known || known.has(note.id));
    setBusy(true); setError(false);
    let offset = 0;
    const timeout = window.setTimeout(() => current.controller.abort(), 60_000);
    async function worker() {
      while (!signal.aborted && offset < items.length) {
        const note = items[offset++];
        const photo = await readPhotos(note.id, signal, viewer);
        if (signal.aborted) return;
        if ([...(known?.get(note.id) ?? [])].some(side => !photo?.[side])) throw new Error('Gespeichertes Foto konnte nicht geladen werden');
        const sides: { front?: string; back?: string } = {};
        const decoding: Promise<void>[] = [];
        for (const side of ['front', 'back'] as const) {
          const image = photo?.[side];
          if (!image) continue;
          const url = URL.createObjectURL(image); current.urls.push(url);
          sides[side] = url; decoding.push(decode(url, signal));
        }
        await Promise.all(decoding);
        images.set(note.id, sides);
      }
    }
    try {
      await Promise.all(Array.from({ length: Math.min(items.length, 4) }, worker));
      if (signal.aborted || job.current !== current) throw new Error('Druckauftrag abgebrochen');
      // Commit before opening the browser's print dialog so all pages have their image URLs.
      flushSync(() => setPaper({ countries, filterLabels, images }));
      window.print();
    } catch {
      current.controller.abort();
      if (job.current === current) {
        job.current = null;
        current.urls.forEach(url => URL.revokeObjectURL(url));
        setPaper(undefined); setBusy(false); setError(true);
      }
    } finally { window.clearTimeout(timeout); }
  }
  return <>
    <button className="album-control" type="button" disabled={busy || !countries.length} onClick={() => void printView()}>
      <Icon name="download" size={16} /> {busy ? 'Druck wird vorbereitet …' : 'Ansicht drucken / PDF'}
    </button>
    {error && <p className="album-print-error" role="alert">Der Druck konnte nicht vorbereitet werden. Prüfe die Verbindung und versuche es erneut.</p>}
    {paper && createPortal(<PrintPaper {...paper} />, document.body)}
  </>;
}

function PrintPaper({ countries, filterLabels, images }: Paper) {
  return <article className="inventory-paper album-print-paper">
    <h1>Banknotenalbum · Meine Sammlung</h1>
    <p>{filterLabels.length ? `Filter: ${filterLabels.join(' · ')}` : 'Alle Ausgabegebiete und Serien'}</p>
    {countries.map(row => <section key={row.key}>
      <h2>{row.label}</h2>
      {row.currencies.map(currency => <section key={currency.key}>
        <h3>{currency.label}</h3>
        {currency.series.map(group => <section key={group.series.id} className="album-print-series">
          <h4>{group.series.name} <small>{group.metrics.total ? `${group.metrics.owned}/${group.metrics.total}` : 'Kein Soll'}</small></h4>
          {group.owned.length > 0 && <ul className="album-print-notes">{group.owned.map(note => {
            const sides = images.get(note.id);
            return <li className="inventory-row" key={note.id}>
              <strong>{formatDenomination(note.denomination)} · {group.series.currency}</strong>
              {note.year && <span> · {note.year}</span>}
              <div className="inventory-photos">
                {sides?.front && <img src={sides.front} alt="Vorderseite" />}
                {sides?.back && <img src={sides.back} alt="Rückseite" />}
                {!sides?.front && !sides?.back && <span>Ohne Foto</span>}
              </div>
            </li>;
          })}</ul>}
          {group.missing.length > 0 && <p className="album-print-gaps"><strong>Fehlt:</strong> {group.missing.map(([value]) => formatDenomination(value)).join(' · ')}</p>}
          {!group.owned.length && !group.missing.length && <p>Noch keine Scheine.</p>}
        </section>)}
      </section>)}
    </section>)}
  </article>;
}
