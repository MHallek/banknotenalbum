import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import type { Side } from '../lib/model';
import { constrainPose, facing, MAX_ZOOM, MIN_ZOOM, nextTurn, perspective, pinchPose } from '../lib/vitrine-geometry';
import type { Point, Pose, Scene } from '../lib/vitrine-geometry';
import { noteTone } from '../lib/vitrine-palette';
import type { NoteTone } from '../lib/vitrine-palette';

export type VitrinePhoto = { url: string; width: number; height: number; tone?: NoteTone };

/** undefined = decoding; null = absent or unreadable. Never retain a URL across blobs. */
export function useVitrinePhoto(blob?: Blob) {
  const [result, setResult] = useState<{ blob: Blob; photo: VitrinePhoto | null }>();
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      const width = image.naturalWidth, height = image.naturalHeight;
      let tone: NoteTone | undefined;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 32; canvas.height = 32;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx && width && height) {
          ctx.drawImage(image, width * .12, height * .12, width * .76, height * .76, 0, 0, 32, 32);
          tone = noteTone(ctx.getImageData(0, 0, 32, 32).data);
        }
      } catch { /* A colour sampling failure must not hide the photo. */ }
      setResult({ blob, photo: width && height ? { url, width, height, tone } : null });
    };
    image.onerror = () => setResult({ blob, photo: null });
    image.src = url;
    return () => {
      image.onload = null; image.onerror = null;
      URL.revokeObjectURL(url);
    };
  }, [blob]);
  return !blob ? null : result && result.blob === blob ? result.photo : undefined;
}

const emptyScene: Scene = { width: 0, height: 0, paperWidth: 0, paperHeight: 0 };
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
type Gesture = { kind: 'drag'; previous: Point; active: boolean } |
  { kind: 'pinch'; start: Pose; center: Point; from: Point; distance: number };

export function VitrineOrbit({ id, front, back, initialSide, onSide }: {
  id: string; front: VitrinePhoto; back: VitrinePhoto; initialSide: Side; onSide: (side: Side) => void;
}) {
  const [pose, setPose] = useState<Pose>(() => ({ yaw: initialSide === 'back' ? 166 : -14, pitch: 9, zoom: 1, x: 0, y: 0 }));
  const [scene, setScene] = useState(emptyScene);
  const [panMode, setPanMode] = useState(false);
  const [grabbing, setGrabbing] = useState(false);
  const position = useRef(pose);
  const dimensions = useRef(emptyScene);
  const handle = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const animation = useRef(0);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const helpId = useId();
  const side = facing(pose.yaw);
  const zoomPercent = Math.round(pose.zoom * 100);
  const canPan = pose.zoom > 1;
  const shifts = panMode && canPan;

  useLayoutEffect(() => {
    const viewport = handle.current, rotor = paper.current;
    if (!viewport || !rotor) return;
    function resize() {
      if (!viewport || !rotor) return;
      const measured = { width: viewport.clientWidth, height: viewport.clientHeight,
        paperWidth: rotor.offsetWidth, paperHeight: rotor.offsetHeight };
      const old = dimensions.current;
      if (measured.width === old.width && measured.height === old.height &&
        measured.paperWidth === old.paperWidth && measured.paperHeight === old.paperHeight) return;
      dimensions.current = measured;
      setScene(measured);
      position.current = constrainPose(position.current, measured);
      setPose(position.current);
    }
    resize();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', resize);
      return () => window.removeEventListener('resize', resize);
    }
    const observer = new ResizeObserver(resize);
    observer.observe(viewport);
    observer.observe(rotor);
    return () => observer.disconnect();
  }, []);
  useEffect(() => () => cancelAnimationFrame(animation.current), []);

  function update(next: Pose) {
    const before = facing(position.current.yaw);
    const value = constrainPose(next, dimensions.current);
    position.current = value;
    setPose(value);
    if (value.zoom <= 1) setPanMode(false);
    const after = facing(value.yaw);
    if (before !== after) onSide(after);
  }
  function rotateTo(yaw: number, pitch: number, duration: number) {
    cancelAnimationFrame(animation.current);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      update({ ...position.current, yaw, pitch });
      return;
    }
    const from = position.current, start = performance.now();
    function frame(now: number) {
      const t = Math.max(0, Math.min(1, (now - start) / duration));
      const ease = t * t * (3 - 2 * t);
      update({ ...position.current, yaw: from.yaw + (yaw - from.yaw) * ease,
        pitch: from.pitch + (pitch - from.pitch) * ease });
      if (t < 1) animation.current = requestAnimationFrame(frame);
    }
    animation.current = requestAnimationFrame(frame);
  }
  function turn() {
    if (!pointers.current.size) rotateTo(nextTurn(position.current.yaw), 6, 490);
  }
  function zoom(delta: -1 | 1 | 'reset') {
    if (pointers.current.size) return;
    const current = position.current;
    let next = 1;
    if (delta !== 'reset') {
      // Bring pinch values back to the nearest step in the chosen direction.
      const step = current.zoom * 4;
      next = (delta > 0 ? Math.floor(step + .00001) + 1 : Math.ceil(step - .00001) - 1) / 4;
      if ((delta < 0 && current.zoom <= MIN_ZOOM) || (delta > 0 && current.zoom >= MAX_ZOOM)) return;
    }
    update({ ...current, zoom: next, x: delta === 'reset' ? 0 : current.x, y: delta === 'reset' ? 0 : current.y });
  }
  function rebase(bounds: DOMRect) {
    const [a, b] = pointers.current.values();
    if (!a) gesture.current = null;
    else if (!b) gesture.current = { kind: 'drag', previous: a, active: false };
    else {
      const center = { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
      const mid = midpoint(a, b);
      gesture.current = { kind: 'pinch', start: position.current, center,
        from: { x: mid.x - center.x, y: mid.y - center.y }, distance: Math.max(1, distance(a, b)) };
    }
    setGrabbing(Boolean(a && b));
  }
  function down(event: PointerEvent<HTMLDivElement>) {
    const count = pointers.current.size;
    if (event.button !== 0 || count >= 2 || (count && event.pointerType !== 'touch')) return;
    cancelAnimationFrame(animation.current);
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    rebase(event.currentTarget.getBoundingClientRect());
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const active = gesture.current;
    if (!active || !pointers.current.has(event.pointerId)) return;
    const point = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, point);
    if (active.kind === 'pinch') {
      const [a, b] = pointers.current.values();
      if (!a || !b) return;
      const mid = midpoint(a, b);
      update(pinchPose(active.start, active.from, { x: mid.x - active.center.x, y: mid.y - active.center.y },
        distance(a, b) / active.distance, dimensions.current));
      return;
    }
    const dx = point.x - active.previous.x, dy = point.y - active.previous.y;
    if (!active.active) {
      if (Math.hypot(dx, dy) < 4) return;
      active.active = true;
      setGrabbing(true);
    }
    active.previous = point;
    const current = position.current;
    if (current.zoom > 1 && (panMode || (event.pointerType === 'mouse' && event.shiftKey))) {
      update({ ...current, x: current.x + dx, y: current.y + dy });
    } else {
      const speed = 245 / Math.max(180, Math.min(570, dimensions.current.width * .8));
      update({ ...current, yaw: current.yaw + dx * speed, pitch: current.pitch - dy * .39 });
    }
  }
  function end(event: PointerEvent<HTMLDivElement>) {
    if (pointers.current.delete(event.pointerId)) rebase(event.currentTarget.getBoundingClientRect());
  }
  function keys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.metaKey || event.ctrlKey || pointers.current.size) return;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' ', '+', '-', '0'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    if (event.key === 'Enter' || event.key === ' ') turn();
    else if (event.key === '+') zoom(1);
    else if (event.key === '-') zoom(-1);
    else if (event.key === '0') zoom('reset');
    else {
      cancelAnimationFrame(animation.current);
      const current = position.current;
      const dx = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
      const dy = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
      if (current.zoom > 1 && (panMode || event.shiftKey)) {
        update({ ...current, x: current.x + 30 * dx, y: current.y + 30 * dy });
      } else update({ ...current, yaw: current.yaw + 13 * dx, pitch: current.pitch - 7 * dy });
    }
  }
  const yaw = pose.yaw * Math.PI / 180, pitch = pose.pitch * Math.PI / 180;
  const profile = Math.abs(Math.cos(yaw));
  const light = Math.cos(yaw) * Math.sin(yaw) * 2;
  // Separate floor shadow and neutral grazing light: neither can flatten the paper mesh.
  const artwork = {
    '--note-ratio': front.width / front.height,
    '--paper-light-left': Math.max(0, light) * .075,
    '--paper-light-right': Math.max(0, -light) * .075,
    '--paper-shade': (1 - profile) * .12,
    transform: `translate(${pose.x}px, ${pose.y}px) scale(${pose.zoom}) perspective(${perspective(scene)}px) rotateX(${pose.pitch}deg) rotateY(${pose.yaw}deg)`,
  } as CSSProperties;
  const shadow = {
    '--note-ratio': front.width / front.height,
    transform: `translate(${pose.x * .85 + Math.sin(yaw * 2) * 13}px, ${pose.y * .85 + scene.paperHeight * .48 + 10}px) rotate(${Math.sin(yaw * 2) * 8}deg) scale(${(.17 + .83 * profile) * pose.zoom}, ${(.18 + Math.abs(Math.sin(pitch)) * .13) * pose.zoom})`,
    opacity: .4 + profile * .36,
  } as CSSProperties;
  const faceName = side === 'front' ? 'Vorderseite' : 'Rückseite';

  return <div id={id} className="vitrine-orbit" role="group" aria-label="Drehbarer Schein">
    <div className="vitrine-orbit-window">
      <div ref={handle} className={`vitrine-orbit-handle${grabbing ? ' is-grabbing' : ''}${shifts ? ' is-panning' : ''}`} role="group" tabIndex={0}
        aria-label={`3D-Schein: ${faceName}`} aria-describedby={helpId} onKeyDown={keys}
        onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
        <div className="vitrine-orbit-shadow" aria-hidden="true" style={shadow} />
        <div ref={paper} className="vitrine-orbit-rotor" data-facing={side} aria-hidden="true" style={artwork}>
          <div className="vitrine-orbit-face is-front"><img src={front.url} alt="" draggable={false} /></div>
          <div className="vitrine-orbit-face is-back"><img src={back.url} alt="" draggable={false} /></div>
          <div className="vitrine-orbit-edge is-left" /><div className="vitrine-orbit-edge is-right" />
          <div className="vitrine-orbit-edge is-top" /><div className="vitrine-orbit-edge is-bottom" />
        </div>
      </div>
    </div>
    <p id={helpId} className="vitrine-orbit-help">Ziehen oder Pfeiltasten: drehen. Eingabetaste: wenden. Plus, Minus oder zwei Finger: zoomen. Null: Zoom zurücksetzen. „Verschieben“ ist beim Hineinzoomen verfügbar.</p>
    <div className="vitrine-orbit-meta">
      <button type="button" className="vitrine-turn" aria-label="Wenden" onClick={turn}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d="M4 11a8 8 0 1 1 2.3 6.6M4 5v6h6" /></svg><span>Wenden</span>
      </button>
      <span className="vitrine-orbit-hint" aria-hidden="true">{shifts ? 'Ziehen zum Verschieben' : 'Ziehen zum Drehen'}</span>
      <div className="vitrine-orbit-controls">
        {canPan && <button className="vitrine-orbit-pan" type="button" aria-label="Verschieben" aria-pressed={shifts} title="Verschieben" onClick={() => setPanMode(active => !active)}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v18M3 12h18M9 6l3-3 3 3m-6 12 3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3" /></svg><span>Verschieben</span>
        </button>}
        <div className="vitrine-orbit-zoom" role="group" aria-label="3D-Zoom">
          <button type="button" aria-label="Verkleinern" aria-disabled={pose.zoom <= MIN_ZOOM} onClick={() => zoom(-1)}><span aria-hidden="true">−</span></button>
          <button type="button" className="vitrine-orbit-percent" aria-label={`Zoom zurücksetzen (aktuell ${zoomPercent} Prozent)`} title="Zoom zurücksetzen" onClick={() => zoom('reset')}>{zoomPercent} %</button>
          <button type="button" aria-label="Vergrößern" aria-disabled={pose.zoom >= MAX_ZOOM} onClick={() => zoom(1)}><span aria-hidden="true">+</span></button>
        </div>
      </div>
    </div>
  </div>;
}
