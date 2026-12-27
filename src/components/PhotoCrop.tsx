import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { insetQuad, moveCorner, rotateQuad } from '../lib/crop';
import type { Quad } from '../lib/crop';
import { errorText } from '../lib/db';
import { makeCroppedPhoto, turnPhoto } from '../lib/images';
import './PhotoCrop.css';

export type CropDraft = { source: HTMLCanvasElement; suggestion?: Quad };
const corners = ['Ecke 1', 'Ecke 2', 'Ecke 3', 'Ecke 4'];

export function PhotoCrop({ draft, sideLabel, onCancel, onAccept }: {
  draft: CropDraft; sideLabel: string; onCancel: () => void; onAccept: (image: Blob) => void;
}) {
  const [source, setSource] = useState(draft.source);
  const [suggestion, setSuggestion] = useState(draft.suggestion);
  const [quad, setQuad] = useState<Quad>(() => draft.suggestion ?? insetQuad());
  const [edited, setEdited] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const savingRef = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; index: number; offsetX: number; offsetY: number } | null>(null);
  const titleId = useId(), descId = useId();

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const before = document.activeElement;
    el.showModal();
    title.current?.focus();
    return () => { el.close(); if (before instanceof HTMLElement) before.focus(); };
  }, []);
  useEffect(() => {
    const el = preview.current;
    if (!el) return;
    const max = Math.min(1, 1100 / Math.max(source.width, source.height));
    el.width = Math.max(1, Math.round(source.width * max));
    el.height = Math.max(1, Math.round(source.height * max));
    el.getContext('2d')?.drawImage(source, 0, 0, el.width, el.height);
  }, [source]);

  function begin(event: PointerEvent<HTMLButtonElement>, index: number) {
    if (savingRef.current || drag.current || event.button !== 0) return;
    const bounds = stage.current?.getBoundingClientRect();
    if (!bounds?.width || !bounds.height) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, index, offsetX: (event.clientX - bounds.left) / bounds.width - quad[index].x,
      offsetY: (event.clientY - bounds.top) / bounds.height - quad[index].y };
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const d = drag.current, bounds = stage.current?.getBoundingClientRect();
    if (!d || d.id !== event.pointerId || !bounds?.width || !bounds.height) return;
    const x = (event.clientX - bounds.left) / bounds.width - d.offsetX;
    const y = (event.clientY - bounds.top) / bounds.height - d.offsetY;
    setQuad(q => moveCorner(q, d.index, x, y)); setEdited(true);
  }
  function stop(event: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.id === event.pointerId) drag.current = null;
  }
  function nudge(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = event.shiftKey ? 0.02 : 0.004;
    const x = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
    const y = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
    if (!x && !y) return;
    event.preventDefault();
    setQuad(q => moveCorner(q, index, q[index].x + x, q[index].y + y)); setEdited(true);
  }
  function rotate() {
    try {
      setSource(turnPhoto(source));
      setQuad(rotateQuad);
      setSuggestion(q => q && rotateQuad(q));
      setError('');
    } catch (err) { setError(errorText(err)); }
  }
  async function finish(applyCrop: boolean) {
    if (savingRef.current) return;
    savingRef.current = true; setSaving(true); setError('');
    try {
      const img = await makeCroppedPhoto(source, applyCrop ? quad : undefined);
      onAccept(img);
    } catch (err) {
      setError(errorText(err)); savingRef.current = false; setSaving(false);
    }
  }
  const coords = quad.map(p => `${p.x * 1000},${p.y * 1000}`).join(' ');
  return createPortal(<dialog ref={dialog} className="crop-dialog" aria-labelledby={titleId} aria-describedby={descId}
    onCancel={event => { event.preventDefault(); if (!savingRef.current) onCancel(); }}>
    <div className="crop-shell">
      <div className="crop-header">
        <div><p className="crop-kicker">FOTO · {sideLabel}</p><h2 ref={title} id={titleId} tabIndex={-1}>Schein zuschneiden</h2></div>
        <button type="button" className="crop-close" aria-label="Zuschnitt abbrechen" disabled={saving} onClick={onCancel}>×</button>
      </div>
      <p className="crop-help" id={descId}>
        {suggestion ? 'Kanten gefunden. Prüfe den Rahmen und zieh die Griffe bei Bedarf nach.' : 'Keine eindeutigen Kanten gefunden. Zieh die vier Griffe auf die Ecken des Scheins.'}
        <span className="crop-keyboard"> Mit den Pfeiltasten kannst du einen fokussierten Griff verschieben.</span>
      </p>
      <div className="crop-stage" ref={stage} style={{ width: `min(100%, ${52 * source.width / source.height}dvh)`, aspectRatio: `${source.width} / ${source.height}` }}>
        <canvas ref={preview} role="img" aria-label={`Aufnahme der ${sideLabel} mit Schnittrahmen`} />
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
          <path fillRule="evenodd" d={`M0 0H1000V1000H0Z M${coords.replace(/ /g, ' L')}Z`} />
          <polygon points={coords} vectorEffect="non-scaling-stroke" />
        </svg>
        {quad.map((p, index) => <button key={index} type="button" className="crop-handle" aria-label={corners[index]} disabled={saving}
          style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }} onPointerDown={event => begin(event, index)}
          onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
          onKeyDown={event => nudge(event, index)}><span>{index + 1}</span></button>)}
      </div>
      <div className="crop-tools">
        <button type="button" className="btn secondary compact" disabled={saving} onClick={rotate}>↻ 90° drehen</button>
        <button type="button" className="btn quiet compact" disabled={saving || !edited}
          onClick={() => { setQuad(suggestion ?? insetQuad()); setEdited(false); }}>Rahmen zurücksetzen</button>
      </div>
      {error && <p className="crop-error" role="alert">{error}</p>}
      <div className="crop-actions">
        <button type="button" className="btn secondary" disabled={saving} onClick={() => void finish(false)}>Ganzes Foto verwenden</button>
        <button type="button" className="btn primary" disabled={saving} onClick={() => void finish(true)}>{saving ? 'Bild wird bearbeitet …' : 'Zuschnitt übernehmen'}</button>
      </div>
    </div>
  </dialog>, document.body);
}
