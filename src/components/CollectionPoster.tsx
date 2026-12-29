import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { formatDenomination } from '../lib/model';
import type { Side } from '../lib/model';
import { makePosterTurnPlan, POSTER_TILE_MS, POSTER_TURN_MS, sortPoster } from '../lib/poster';
import type { PosterEntry, PosterSort } from '../lib/poster';
import { usePhotos, useThumbnail } from '../lib/usePhotos';
import './CollectionPoster.css';

const PAGE_SIZE = 24;
const sortOptions: { id: PosterSort; label: string }[] = [
  { id: 'country', label: 'Ausgabegebiet' }, { id: 'year', label: 'Druckjahr' },
  { id: 'denomination', label: 'Nennwert' }, { id: 'value', label: 'Schätzwert' },
];

function usePosterImage(blob?: Blob) {
  const [source, setSource] = useState<{ blob: Blob; url: string }>();
  const [status, setStatus] = useState<{ url: string; ratio?: number }>();
  useEffect(() => {
    if (!blob) { setSource(undefined); return; }
    const url = URL.createObjectURL(blob);
    setSource({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  const url = source?.blob === blob ? source?.url : undefined;
  const resolved = status?.url === url ? status : undefined;
  return { url, ratio: resolved?.ratio, ready: resolved?.ratio !== undefined,
    broken: Boolean(resolved && resolved.ratio === undefined), setStatus };
}

type OpenPoster = (entry: PosterEntry, startSide?: Side) => void;

function PosterTile({ entry, showBack, delay, open }: { entry: PosterEntry; showBack: boolean; delay?: number; open: OpenPoster }) {
  const { note, series } = entry;
  const { ref, visible } = useThumbnail();
  const { photos, error } = usePhotos(visible ? note.id : undefined);
  const front = usePosterImage(photos?.front);
  const back = usePosterImage(photos?.back);
  const paired = front.ready && back.ready;
  const displayBack = back.ready && (showBack || !front.ready);
  const anyReady = front.ready || back.ready;
  const unavailable = visible && (Boolean(error) || (photos !== undefined && !anyReady
    && (!photos?.front || front.broken) && (!photos?.back || back.broken)));
  const moving = paired && delay !== undefined;
  // Hold the old footprint until the staggered turn completes.
  const sizeFromBack = moving ? !displayBack : displayBack;
  const ratio = (sizeFromBack ? back.ratio : front.ratio) ?? 2;
  const tileStyle = { '--poster-ratio': ratio } as CSSProperties;
  const name = [formatDenomination(note.denomination) + ' ' + series.currency, series.country, series.name, note.year, note.serial].filter(Boolean).join(' · ');
  const motion = moving ? {
    '--poster-delay': `${delay}ms`, '--poster-duration': `${POSTER_TILE_MS}ms`,
    '--poster-from': displayBack ? '0deg' : '180deg', '--poster-to': displayBack ? '180deg' : '0deg',
  } as CSSProperties : undefined;
  return <button ref={ref} type="button" className="note-poster-tile" style={tileStyle} aria-haspopup="dialog"
    aria-label={`${name} – Vitrine öffnen`} title={name} data-poster-id={paired ? note.id : undefined}
    onClick={() => open(entry, displayBack && !moving ? 'back' : undefined)}>
    <span className="note-poster-tile-lift" aria-hidden="true">
      <span className="note-poster-turn" data-reverse={displayBack || undefined} data-turning={moving || undefined} style={motion}>
        <span className="note-poster-face">{front.url && <img alt="" src={front.url} draggable={false}
          onLoad={({ currentTarget: image }) => front.setStatus({ url: front.url!,
            ratio: image.naturalHeight ? image.naturalWidth / image.naturalHeight : undefined })}
          onError={() => front.setStatus({ url: front.url! })} />}</span>
        <span className="note-poster-face note-poster-face-back">{back.url && <img alt="" src={back.url} draggable={false}
          onLoad={({ currentTarget: image }) => back.setStatus({ url: back.url!,
            ratio: image.naturalHeight ? image.naturalWidth / image.naturalHeight : undefined })}
          onError={() => back.setStatus({ url: back.url! })} />}</span>
      </span>
      {!anyReady && <span className="note-poster-placeholder">{unavailable && 'Foto nicht verfügbar'}</span>}
    </span>
  </button>;
}

export function CollectionPoster({ entries, open }: { entries: readonly PosterEntry[]; open: OpenPoster }) {
  const heading = useId();
  const grid = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [sort, setSort] = useState<PosterSort>('country');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [back, setBack] = useState(false);
  const [turnPlan, setTurnPlan] = useState<ReadonlyMap<string, number>>();
  const ordered = useMemo(() => sortPoster(entries, sort), [entries, sort]);
  const canTurn = entries.some(entry => entry.paired);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    const wall = grid.current;
    if (!wall) return;
    const tiles = Array.from(wall.querySelectorAll<HTMLElement>('.note-poster-tile'));
    function markEdgeRows() {
      const positions = tiles.map(tile => tile.offsetTop);
      const top = Math.min(...positions), bottom = Math.max(...positions);
      tiles.forEach((tile, index) => {
        tile.toggleAttribute('data-poster-top', positions[index] === top);
        tile.toggleAttribute('data-poster-bottom', positions[index] === bottom);
      });
    }
    markEdgeRows();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', markEdgeRows);
      return () => window.removeEventListener('resize', markEdgeRows);
    }
    const observer = new ResizeObserver(markEdgeRows);
    observer.observe(wall);
    tiles.forEach(tile => observer.observe(tile));
    return () => observer.disconnect();
  }, [ordered, limit]);

  function turn() {
    if (!canTurn || timer.current !== undefined) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ids: string[] = [];
    if (!reduced) grid.current?.querySelectorAll<HTMLButtonElement>('[data-poster-id]').forEach(tile => {
      const area = tile.getBoundingClientRect();
      const id = tile.dataset.posterId;
      if (id && area.bottom > 0 && area.top < window.innerHeight) ids.push(id);
    });
    if (ids.length) {
      setTurnPlan(makePosterTurnPlan(ids));
      timer.current = window.setTimeout(() => { timer.current = undefined; setTurnPlan(undefined); }, POSTER_TURN_MS);
    }
    setBack(value => !value);
  }

  if (!entries.length) return null;
  return <section className="note-poster" aria-labelledby={heading}>
    <div className="note-poster-bar">
      <h2 id={heading}>Bilderwand</h2>
      <div className="note-poster-actions">
        <span className="note-poster-order">
          <select aria-label="Bilderwand sortieren" value={sort} onChange={event => setSort(event.target.value as PosterSort)}>
            {sortOptions.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
          <svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </span>
        {canTurn && <button className="note-poster-control" type="button" onClick={turn} aria-pressed={back}
          aria-label="Wenden: Rückseiten anzeigen" aria-disabled={Boolean(turnPlan)}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true"><path d="M4 12a8 8 0 0 1 13.7-5.7L20 9m0-5v5h-5m5 3a8 8 0 0 1-13.7 5.7L4 15m0 5v-5h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
          Wenden
        </button>}
      </div>
    </div>
    <div className="note-poster-grid" ref={grid}>
      {ordered.slice(0, limit).map(entry => <PosterTile key={entry.note.id} entry={entry} showBack={back} delay={turnPlan?.get(entry.note.id)} open={open} />)}
    </div>
    {ordered.length > limit && <button type="button" className="note-poster-more" onClick={() => setLimit(value => value + PAGE_SIZE)}>
      Mehr Scheine <small>{limit} / {ordered.length}</small>
    </button>}
  </section>;
}
