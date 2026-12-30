import { useAlbumViewer } from '../lib/usePhotos';
import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { usePhotos } from '../lib/usePhotos';
import { formatDenomination } from '../lib/model';
import type { Note, Series, Side } from '../lib/model';
import type { PosterEntry } from '../lib/poster';
import { Icon } from './ui';
import { useVitrinePhoto, VitrineOrbit } from './VitrineOrbit';
import type { OrbitControls, VitrinePhoto } from './VitrineOrbit';
import './Vitrine.css';

const sides = { front: 'Vorderseite', back: 'Rückseite' } as const;

type View = Side | 'orbit';

function LightTable({ note, tableId, initialSide, front, back }: {
  note: Note; tableId: string; initialSide?: Side; front: VitrinePhoto | null; back: VitrinePhoto | null;
}) {
  const [selectedView, setSelectedView] = useState<View>();
  const [orbitSide, setOrbitSide] = useState<Side | undefined>(initialSide);
  const [magnified, setMagnified] = useState(false);
  const viewer = useRef<HTMLDivElement>(null);
  const orbitControls = useRef<OrbitControls>(null);
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number } | null>(null);
  const canOrbit = Boolean(front && back && typeof CSS !== 'undefined' && CSS.supports('transform-style', 'preserve-3d'));
  const preferBack = initialSide === 'back' && (Boolean(back) || !front);
  const defaultSide: Side = preferBack || (!front && Boolean(back)) ? 'back' : 'front';
  const view: View = selectedView && (selectedView !== 'orbit' || canOrbit) ? selectedView : canOrbit ? 'orbit' : defaultSide;
  const side: Side = view === 'orbit' ? orbitSide ?? defaultSide : view;
  const photo = side === 'front' ? front : back;
  const zoomed = view !== 'orbit' && magnified && Boolean(photo);
  const motif = side === 'front' ? note.frontMotif : note.backMotif;
  const comment = side === 'front' ? note.frontNote : note.backNote;

  useEffect(() => {
    const el = viewer.current;
    if (!el) return;
    drag.current = null;
    el.scrollLeft = zoomed ? (el.scrollWidth - el.clientWidth) / 2 : 0;
    el.scrollTop = zoomed ? (el.scrollHeight - el.clientHeight) / 2 : 0;
  }, [zoomed, view]);

  function selectView(next: View) {
    if (next === view) return;
    setSelectedView(next);
    setOrbitSide(next === 'orbit' ? side : next);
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
    <div className={`vitrine-stage${view === 'orbit' ? ' is-orbit' : ''}`}>
      {view === 'orbit' && front && back ?
        <VitrineOrbit id={tableId} front={front} back={back} initialSide={side} onSide={setOrbitSide} controls={orbitControls} /> :
        <div id={tableId} ref={viewer} role="region" aria-label={`Leuchttisch: ${sides[side]}`}
          tabIndex={zoomed ? 0 : undefined} className={`vitrine-viewport${zoomed ? ' is-zoomed' : ''}`}
          onPointerDown={startDrag} onPointerMove={moveDrag} onLostPointerCapture={() => { drag.current = null; }}>
          <div className="vitrine-canvas">
            {photo ? <img src={photo.url} alt={motif ? `${sides[side]}: ${motif}` : sides[side]} draggable={false} /> :
              <div className="vitrine-placeholder"><Icon name="image" size={34} />
                <p role="status">Kein darstellbares Foto der {sides[side]}</p>
              </div>}
          </div>
        </div>}
    </div>
    <div className="vitrine-tools">
      <div className="vitrine-switch" role="group" aria-label="Ansicht des Scheins">
        {canOrbit && <button type="button" aria-pressed={view === 'orbit'} aria-controls={tableId} onClick={() => selectView('orbit')}>3D</button>}
        <button type="button" aria-pressed={view === 'front'} aria-controls={tableId} onClick={() => selectView('front')}>Vorderseite</button>
        <button type="button" aria-pressed={view === 'back'} aria-controls={tableId} onClick={() => selectView('back')}>Rückseite</button>
      </div>
      {view === 'orbit' ? <button type="button" className="vitrine-turn" aria-controls={tableId}
        onClick={() => orbitControls.current?.turn()}><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d="M4 11a8 8 0 1 1 2.3 6.6M4 5v6h6" /></svg><span>Wenden</span></button> :
        <button type="button" className="vitrine-zoom" disabled={!photo} aria-pressed={zoomed} aria-controls={tableId}
        onClick={() => { setSelectedView(view); setMagnified(value => !value); }}><Icon name="search" size={17} /> Zoom 2×</button>}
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

type VitrineProps = { startId: string; startSide?: Side; close: () => void } & (
  { notes: readonly Note[]; series: Series; tour?: never } |
  { notes?: never; series?: never; tour: readonly PosterEntry[] }
);

export function Vitrine({ notes, startId, startSide, series, tour, close }: VitrineProps) {
  const viewer = useAlbumViewer();
  const dialog = useRef<HTMLDialogElement>(null);
  const backdropPress = useRef<{ id: number; x: number; y: number; released?: boolean } | null>(null);
  const headingId = useId();
  const tableId = useId();
  const [activeId, setActiveId] = useState(startId);
  const count = tour?.length ?? notes?.length ?? 0;
  const index = Math.max(0, tour
    ? tour.findIndex(entry => entry.note.id === activeId)
    : (notes?.findIndex(note => note.id === activeId) ?? -1));
  const note = tour ? tour[index]?.note : notes?.[index];
  const activeSeries = tour ? tour[index]?.series : series;
  const { photos, error, retry } = usePhotos(note?.id);
  const front = useVitrinePhoto(photos?.front);
  const back = useVitrinePhoto(photos?.back);
  const tone = front?.tone ?? back?.tone;
  const palette = tone ? {
    '--v-hue': tone.hue, '--v-saturation': `${tone.saturation}%`,
    // Explicit colors keep the outer dialog tinted even if a browser cannot resolve
    // the shell's nested CSS math. The stage still uses its original variables.
    backgroundColor: `hsl(${tone.hue}, ${Math.max(34, tone.saturation)}%, 16%)`,
    backgroundImage: `linear-gradient(160deg, hsl(${tone.hue}, ${Math.max(34, tone.saturation)}%, 16%) 12%, hsl(${tone.hue}, 22%, 7%) 94%)`,
    borderColor: `hsl(${tone.hue}, 23%, 32%)`,
  } as CSSProperties : undefined;
  const waiting = !error && (photos === undefined || front === undefined || back === undefined);
  const pending = waiting || Boolean(error);
  const focusAfterLoad = useRef<'prev' | 'next' | 'close'>('close');
  const showNavigation = !pending || Boolean(tour && (error || focusAfterLoad.current !== 'close'));

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => { if (el.open) el.close(); };
  }, []);

  useEffect(() => {
    const el = dialog.current;
    if (!el?.open || (el.contains(document.activeElement) && document.activeElement !== el)) return;
    const navigation = focusAfterLoad.current === 'prev' ? '.vitrine-pagination button:first-child' :
      focusAfterLoad.current === 'next' ? '.vitrine-pagination button:last-child' : undefined;
    const target = (navigation ? el.querySelector<HTMLButtonElement>(navigation) : null) ??
      (pending ? (error ? el.querySelector<HTMLButtonElement>('.vitrine-retry') : el) : el.querySelector<HTMLButtonElement>('.vitrine-close'));
    target?.focus({ preventScroll: true });
  }, [pending, error]);

  function dismiss() {
    dialog.current?.close();
    close();
  }
  function isBackdrop(event: PointerEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget) return false;
    // Native dialogs retarget backdrop events to the dialog itself. Its padding is not outside.
    const box = event.currentTarget.getBoundingClientRect();
    return event.clientX < box.left || event.clientX >= box.right || event.clientY < box.top || event.clientY >= box.bottom;
  }
  function startBackdropPress(event: PointerEvent<HTMLDialogElement>) {
    backdropPress.current = event.isPrimary && event.button === 0 && isBackdrop(event)
      ? { id: event.pointerId, x: event.clientX, y: event.clientY }
      : null;
  }
  function moveBackdropPress(event: PointerEvent<HTMLDialogElement>) {
    const press = backdropPress.current;
    if (press && (press.id !== event.pointerId || Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8)) {
      backdropPress.current = null;
    }
  }
  function endBackdropPress(event: PointerEvent<HTMLDialogElement>) {
    moveBackdropPress(event);
    const press = backdropPress.current;
    backdropPress.current = press && isBackdrop(event) ? { ...press, released: true } : null;
  }
  function step(delta: number) {
    const next = tour ? tour[index + delta]?.note : notes?.[index + delta];
    if (showNavigation && next) {
      focusAfterLoad.current = delta < 0 ? 'prev' : 'next';
      setActiveId(next.id);
    }
  }
  function handleKeys(event: KeyboardEvent<HTMLDialogElement>) {
    // Pfeiltasten im fokussierten Zoom-Bereich verschieben das Foto statt zu blättern.
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
      (event.target instanceof Element && event.target.closest('.vitrine-viewport.is-zoomed'))) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const delta = event.key === 'ArrowLeft' ? -1 : 1;
      if (index + delta >= 0 && index + delta < count && event.target instanceof Element && event.target.closest('.vitrine-tools, .vitrine-orbit')) {
        // Beim Blattwechsel wird der Leuchttisch neu aufgebaut. Den Fokus im Dialog halten.
        dialog.current?.querySelector<HTMLButtonElement>('.vitrine-pagination button')?.focus();
      }
      step(delta);
    }
  }

  if (!note || !activeSeries) return null;

  return <dialog ref={dialog} className={pending ? 'vitrine vitrine-pending' : 'vitrine'}
    style={pending ? undefined : palette} aria-labelledby={pending ? undefined : headingId}
    aria-label={waiting ? 'Sammlervitrine wird geladen' : error ? 'Sammlervitrine' : undefined} onKeyDown={handleKeys}
    onPointerDown={startBackdropPress} onPointerMove={moveBackdropPress} onPointerUp={endBackdropPress}
    onPointerCancel={() => { backdropPress.current = null; }}
    onClick={event => {
      const pressedOutside = backdropPress.current?.released;
      backdropPress.current = null;
      if (pressedOutside && event.target === event.currentTarget) dismiss();
    }}
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    {waiting ? <div className="vitrine-loading" role="status">
      <span className="vitrine-spinner" aria-hidden="true" />
      <span className="sr-only">Sammlervitrine wird geladen …</span>
    </div> : error ? <div className="vitrine-load-error">
      <p role="alert">Fotos konnten nicht geladen werden.</p>
      <div>
        <button type="button" className="btn secondary compact vitrine-retry" onClick={retry}>Erneut laden</button>
        <button type="button" className="btn quiet compact" onClick={dismiss}>Schließen</button>
      </div>
    </div> : <>
      <div className="vitrine-ambient" aria-hidden="true" />
      <header className="vitrine-header">
        <div>
          <p className="vitrine-kicker"><Icon name="album" size={17} /> {tour ? 'Bilderwand-Rundgang' : 'Sammlervitrine'}</p>
          <h2 id={headingId}>{formatDenomination(note.denomination)} <span>{activeSeries.currency}</span></h2>
          <p className="vitrine-origin">{activeSeries.country} · {activeSeries.name}</p>
        </div>
        <button type="button" className="vitrine-close" aria-label="Vitrine schließen" onClick={dismiss}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      </header>
      <LightTable key={note.id} note={note} tableId={tableId} initialSide={note.id === startId ? startSide : undefined}
        front={front ?? null} back={back ?? null} />
    </>}
    {showNavigation && <footer className="vitrine-footer">
        <div className="vitrine-pagination" role="group" aria-label={tour ? 'In der Bilderwand blättern' : 'In der Serie blättern'}>
          <button type="button" aria-label="Vorheriger Schein" aria-disabled={index === 0} onClick={() => step(-1)}>
            <span className="vitrine-prev"><Icon name="arrow" size={19} /></span>
          </button>
          <span className="vitrine-count" aria-live="polite" aria-atomic="true">{index + 1} / {count}<span className="sr-only"> Scheine</span></span>
          <button type="button" aria-label="Nächster Schein" aria-disabled={index === count - 1} onClick={() => step(1)}>
            <Icon name="arrow" size={19} />
          </button>
        </div>
        {!pending && !viewer && <Link to={`/schein/${note.id}`} onClick={dismiss} className="vitrine-edit">Schein bearbeiten <Icon name="arrow" size={15} /></Link>}
      </footer>}
  </dialog>;
}
