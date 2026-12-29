import { useEffect, useRef } from 'react';
import type { PointerEvent } from 'react';
import { mapCamera, WORLD_HEIGHT, WORLD_WIDTH } from './atlas';
import type { Camera } from './atlas';

type Point = { x: number; y: number };
type Viewport = { center: Point; scale: number };
type Gesture = { camera: Camera; start: Point; distance: number; viewport: Viewport; moved: boolean; target?: string };
const position = (event: PointerEvent<SVGSVGElement>): Point => ({ x: event.clientX, y: event.clientY });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function fingers(points: Map<number, Point>) {
  const [a, b] = points.values();
  if (!a) return;
  return b ? { center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, distance: distance(a, b) }
    : { center: a, distance: 0 };
}

// The SVG uses xMidYMid meet: viewport.scale excludes any letterboxing.
// Anchor the world point under the original midpoint to the moving midpoint.
export function atlasGestureCamera(camera: Camera, viewport: Viewport, start: Point, current: Point, factor: number): Camera {
  const zoom = mapCamera(camera.x, camera.y, camera.zoom * factor).zoom;
  const before = 1 / (viewport.scale * camera.zoom);
  const after = 1 / (viewport.scale * zoom);
  return mapCamera(
    camera.x + (start.x - viewport.center.x) * before - (current.x - viewport.center.x) * after,
    camera.y + (start.y - viewport.center.y) * before - (current.y - viewport.center.y) * after,
    zoom,
  );
}

export function useAtlasGestures(camera: Camera, setCamera: (camera: Camera) => void,
  dismissHover: () => void, pickArea: (id: string) => void) {
  const contacts = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const pending = useRef<Camera | null>(null);
  const frame = useRef<number | null>(null);
  useEffect(() => () => { if (frame.current !== null) cancelAnimationFrame(frame.current); }, []);

  function queue(next: Camera) {
    pending.current = next;
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const cameraToDraw = pending.current;
      pending.current = null;
      if (cameraToDraw) setCamera(cameraToDraw);
    });
  }

  function rebase(svg: SVGSVGElement, moved: boolean, target?: string) {
    const pair = fingers(contacts.current);
    const rect = svg.getBoundingClientRect();
    const scale = Math.min(rect.width / WORLD_WIDTH, rect.height / WORLD_HEIGHT);
    if (!pair || !(scale > 0)) { gesture.current = null; return; }
    gesture.current = { camera: pending.current ?? camera, start: pair.center, distance: pair.distance, moved, target,
      viewport: { center: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, scale } };
  }

  function down(event: PointerEvent<SVGSVGElement>) {
    const active = contacts.current;
    if (event.button !== 0 || active.has(event.pointerId) || (active.size && event.pointerType !== 'touch') || active.size >= 2) return;
    const svg = event.currentTarget;
    const target = event.target instanceof Element ? event.target.closest('[data-area]')?.getAttribute('data-area') : null;
    active.set(event.pointerId, position(event));
    rebase(svg, active.size > 1, target ?? undefined);
    svg.setPointerCapture(event.pointerId);
    dismissHover();
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    const current = gesture.current;
    if (!current || !contacts.current.has(event.pointerId)) return;
    contacts.current.set(event.pointerId, position(event));
    const pair = fingers(contacts.current);
    if (!pair) return;
    if (!current.moved && distance(pair.center, current.start) < 6) return;
    current.moved = true;
    const factor = pair.distance && current.distance >= 1 ? pair.distance / current.distance : 1;
    queue(atlasGestureCamera(current.camera, current.viewport, current.start, pair.center, factor));
  }

  function finish(event: PointerEvent<SVGSVGElement>, allowTap: boolean) {
    const active = contacts.current;
    if (!active.has(event.pointerId)) return;
    const previous = gesture.current;
    if (allowTap) move(event); // Pick up a final movement sample delivered only on pointerup.
    active.delete(event.pointerId);
    if (active.size) { rebase(event.currentTarget, true); return; }
    gesture.current = null;
    if (!allowTap || !previous || previous.moved || !previous.target) return;
    const end = event.currentTarget.ownerDocument.elementFromPoint(event.clientX, event.clientY)?.closest('[data-area]');
    if (end && event.currentTarget.contains(end) && end.getAttribute('data-area') === previous.target) pickArea(previous.target);
  }

  return { active: contacts, bindings: {
    onPointerDown: down, onPointerMove: move, onPointerUp: (event: PointerEvent<SVGSVGElement>) => finish(event, true),
    onPointerCancel: (event: PointerEvent<SVGSVGElement>) => finish(event, false),
    onLostPointerCapture: (event: PointerEvent<SVGSVGElement>) => finish(event, false),
  } };
}
