import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { usePhotos } from '../lib/usePhotos';
import { formatDenomination } from '../lib/model';
import type { Note, Series, Side } from '../lib/model';
import { Icon, PhotoImage } from './ui';
import './Vitrine.css';

const sides = { front: 'Vorderseite', back: 'Rückseite' } as const;

function LightTable({ note, tableId, initialSide }: { note: Note; tableId: string; initialSide?: Side }) {
  const [selectedSide, setSelectedSide] = useState<Side | undefined>(initialSide);
  const [magnified, setMagnified] = useState(false);
  const viewer = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number } | null>(null);
  // undefined = lädt noch, null = für diesen Schein sind keine Bilder gespeichert.
  const { photos, error, retry } = usePhotos(note.id);
  const side = selectedSide ?? (!photos?.front && photos?.back ? 'back' : 'front');
  const blob = photos?.[side];
  const zoomed = magnified && Boolean(blob);
  const motif = side === 'front' ? note.frontMotif : note.backMotif;
  const comment = side === 'front' ? note.frontNote : note.backNote;

  useEffect(() => {
    const el = viewer.current;
    if (!el) return;
    drag.current = null;
    el.scrollLeft = zoomed ? (el.scrollWidth - el.clientWidth) / 2 : 0;
    el.scrollTop = zoomed ? (el.scrollHeight - el.clientHeight) / 2 : 0;
  }, [zoomed]);

  function selectSide(next: Side) {
    if (next === side) return;
    setSelectedSide(next);
    setMagnified(false);
  }
  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!zoomed || event.pointerType !== 'mouse' || event.button !== 0) return;
    const el = event.currentTarget;
    // Die nativen Scrollbalken müssen benutzbar bleiben.
    const bounds = el.getBoundingClientRect();
    if (event.clientX >= bounds.left + el.clientWidth || event.clientY >= bounds.top + el.clientHeight) return;
    el.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left: el.scrollLeft, top: el.scrollTop };
  }
  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    event.currentTarget.scrollLeft = start.left + start.x - event.clientX;
    event.currentTarget.scrollTop = start.top + start.y - event.clientY;
  }

  return <>
    <div className="vitrine-stage">
      <div id={tableId} ref={viewer} role="region" aria-label={`Leuchttisch: ${sides[side]}`}
        tabIndex={zoomed ? 0 : undefined} className={`vitrine-viewport${zoomed ? ' is-zoomed' : ''}`}
        onPointerDown={startDrag} onPointerMove={moveDrag} onLostPointerCapture={() => { drag.current = null; }}>
        <div className="vitrine-canvas">
          {blob ? <PhotoImage blob={blob} alt={motif ? `${sides[side]}: ${motif}` : sides[side]} /> :
            <div className="vitrine-placeholder"><Icon name="image" size={34} />
              <p role="status">{error || (photos === undefined ? 'Foto wird geladen …' : `Kein Foto der ${sides[side]} gespeichert`)}</p>
              {error && <button className="vitrine-zoom" type="button" onPointerDown={event => event.stopPropagation()} onClick={retry}>Erneut laden</button>}
            </div>}
        </div>
      </div>
    </div>
    <div className="vitrine-tools">
      <div className="vitrine-switch" role="group" aria-label="Banknotenseite">
        <button type="button" aria-pressed={side === 'front'} aria-controls={tableId} onClick={() => selectSide('front')}>Vorderseite</button>
        <button type="button" aria-pressed={side === 'back'} aria-controls={tableId} onClick={() => selectSide('back')}>Rückseite</button>
      </div>
      <button type="button" className="vitrine-zoom" disabled={!blob} aria-pressed={zoomed} aria-controls={tableId}
        onClick={() => setMagnified(value => !value)}><Icon name="search" size={17} /> Zoom 2×</button>
    </div>
    {(motif || comment || note.originNote || note.year || note.serial) && <div className="vitrine-caption">
      {(motif || comment) && <div>{motif && <p className="vitrine-motif">{motif}</p>}{comment && <p className="vitrine-comment">{comment}</p>}</div>}
      {note.originNote && <div><p className="vitrine-origin-label">Herkunft</p><p className="vitrine-comment vitrine-origin">{note.originNote}</p></div>}
      {(note.year || note.serial) && <p className="vitrine-specs">{[
        note.year && `Druckjahr ${note.year}`, note.serial && `Seriennummer ${note.serial}`,
      ].filter(Boolean).join(' · ')}</p>}
    </div>}
  </>;
}

export function Vitrine({ notes, startId, startSide, series, close }: { notes: readonly Note[]; startId: string; startSide?: Side; series: Series; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const tableId = useId();
  const [activeId, setActiveId] = useState(startId);
  const index = Math.max(0, notes.findIndex(note => note.id === activeId));
  const note = notes[index];

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => { if (el.open) el.close(); };
  }, []);

  function dismiss() {
    dialog.current?.close();
    close();
  }
  function step(delta: number) {
    const next = notes[index + delta];
    if (next) setActiveId(next.id);
  }
  function handleKeys(event: KeyboardEvent<HTMLDialogElement>) {
    // Pfeiltasten im fokussierten Zoom-Bereich verschieben das Foto statt zu blättern.
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
      (event.target instanceof Element && event.target.closest('.vitrine-viewport.is-zoomed'))) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const delta = event.key === 'ArrowLeft' ? -1 : 1;
      if (notes[index + delta] && event.target instanceof Element && event.target.closest('.vitrine-tools')) {
        // Beim Blattwechsel wird der Leuchttisch neu aufgebaut. Den Fokus im Dialog halten.
        dialog.current?.querySelector<HTMLButtonElement>('.vitrine-pagination button')?.focus();
      }
      step(delta);
    }
  }

  return <dialog ref={dialog} className="vitrine" aria-labelledby={headingId} onKeyDown={handleKeys}
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <header className="vitrine-header">
      <div>
        <p className="vitrine-kicker"><Icon name="album" size={17} /> Sammlervitrine</p>
        <h2 id={headingId}>{formatDenomination(note.denomination)} <span>{series.currency}</span></h2>
        <p className="vitrine-origin">{series.country} · {series.name}</p>
      </div>
      <button type="button" className="vitrine-close" aria-label="Vitrine schließen" onClick={dismiss}>
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
          <path d="m6 6 12 12M18 6 6 18" />
        </svg>
      </button>
    </header>
    <LightTable key={note.id} note={note} tableId={tableId} initialSide={note.id === startId ? startSide : undefined} />
    <footer className="vitrine-footer">
      <div className="vitrine-pagination" role="group" aria-label="In der Serie blättern">
        <button type="button" aria-label="Vorheriger Schein" aria-disabled={index === 0} onClick={() => step(-1)}>
          <span className="vitrine-prev"><Icon name="arrow" size={19} /></span>
        </button>
        <span className="vitrine-count" aria-live="polite">{index + 1} / {notes.length}<span className="sr-only"> Scheine</span></span>
        <button type="button" aria-label="Nächster Schein" aria-disabled={index === notes.length - 1} onClick={() => step(1)}>
          <Icon name="arrow" size={19} />
        </button>
      </div>
      <Link to={`/schein/${note.id}`} onClick={dismiss} className="vitrine-edit">Schein bearbeiten <Icon name="arrow" size={15} /></Link>
    </footer>
  </dialog>;
}
