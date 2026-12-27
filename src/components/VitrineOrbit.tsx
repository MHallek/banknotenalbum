import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import type { Side } from '../lib/model';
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

const clampPitch = (value: number) => Math.max(-50, Math.min(50, value));
const facing = (yaw: number): Side => ((yaw % 360 + 450) % 360 < 180 ? 'front' : 'back');

export function VitrineOrbit({ id, front, back, initialSide, onSide }: {
  id: string; front: VitrinePhoto; back: VitrinePhoto; initialSide: Side; onSide: (side: Side) => void;
}) {
  const [angle, setAngle] = useState(() => ({ yaw: initialSide === 'back' ? 165 : -15, pitch: 8 }));
  const position = useRef(angle);
  const animation = useRef(0);
  const [grabbing, setGrabbing] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number; yaw: number; pitch: number; active: boolean } | null>(null);
  const helpId = useId();
  const side = facing(angle.yaw);
  // Use the selected sides' real photographs. Contain, rather than stretching, if they differ.
  const ratio = front.width / front.height;
  useEffect(() => () => cancelAnimationFrame(animation.current), []);

  function rotate(yaw: number, pitch: number) {
    const previous = facing(position.current.yaw);
    const value = { yaw, pitch: clampPitch(pitch) };
    position.current = value;
    setAngle(value);
    if (previous !== facing(yaw)) onSide(facing(yaw));
  }
  function animate(yaw: number, pitch: number, duration: number) {
    cancelAnimationFrame(animation.current);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { rotate(yaw, pitch); return; }
    const from = position.current, start = performance.now();
    function frame(now: number) {
      const progress = Math.max(0, Math.min(1, (now - start) / duration));
      const ease = progress * progress * (3 - 2 * progress);
      rotate(from.yaw + (yaw - from.yaw) * ease, from.pitch + (pitch - from.pitch) * ease);
      if (progress < 1) animation.current = requestAnimationFrame(frame);
    }
    animation.current = requestAnimationFrame(frame);
  }
  function turn() {
    if (drag.current) return;
    const { yaw } = position.current;
    const center = Math.round(yaw / 180) * 180;
    animate(center + (yaw < center ? -180 : 180), 4, 470);
  }
  function down(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || drag.current) return;
    cancelAnimationFrame(animation.current);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, ...position.current, active: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (!start.active) {
      if (Math.hypot(dx, dy) < 5) return;
      start.active = true;
      setGrabbing(true);
    }
    const speed = 300 / Math.max(220, Math.min(640, event.currentTarget.clientWidth * .75));
    rotate(start.yaw + dx * speed, start.pitch - dy * .43);
  }
  function end(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    setGrabbing(false);
  }
  function keys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || drag.current) return;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' '].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    if (event.key === 'Enter' || event.key === ' ') turn();
    else {
      const { yaw, pitch } = position.current;
      animate(yaw + (event.key === 'ArrowLeft' ? -16 : event.key === 'ArrowRight' ? 16 : 0),
        clampPitch(pitch + (event.key === 'ArrowUp' ? 8 : event.key === 'ArrowDown' ? -8 : 0)), 140);
    }
  }
  return <div id={id} className="vitrine-orbit" role="group" aria-label="Drehbarer Schein" aria-describedby={helpId}>
    <div className={`vitrine-orbit-handle${grabbing ? ' is-grabbing' : ''}`} role="group" tabIndex={0}
      aria-label={`3D-Schein: ${side === 'front' ? 'Vorderseite' : 'Rückseite'}`} aria-describedby={helpId} onKeyDown={keys}
      onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
      <div className="vitrine-orbit-rotor" data-facing={side} aria-hidden="true" style={{ '--note-ratio': ratio,
        transform: `rotateX(${angle.pitch}deg) rotateY(${angle.yaw}deg)` } as CSSProperties}>
        <div className="vitrine-orbit-face is-front"><img src={front.url} alt="" draggable={false} /></div>
        <div className="vitrine-orbit-face is-back"><img src={back.url} alt="" draggable={false} /></div>
        <div className="vitrine-orbit-edge is-left" /><div className="vitrine-orbit-edge is-right" />
        <div className="vitrine-orbit-edge is-top" /><div className="vitrine-orbit-edge is-bottom" />
      </div>
    </div>
    <div className="vitrine-orbit-meta">
      <span id={helpId}>Ziehen zum Drehen<span className="sr-only">. Mit den Pfeiltasten drehen oder mit der Eingabetaste wenden.</span></span>
      <button type="button" className="vitrine-turn" onClick={turn}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d="M4 11a8 8 0 1 1 2.3 6.6M4 5v6h6" /></svg> Wenden
      </button>
    </div>
  </div>;
}
