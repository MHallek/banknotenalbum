import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import './StatisticsLayout.css';

const cardIds = ['copies', 'progress', 'value', 'goals', 'more', 'chart', 'ranking', 'insights', 'coverage', 'inventory', 'quality'] as const;
type CardId = (typeof cardIds)[number];
type Card = { id: CardId; title: string; content: ReactNode; wide?: boolean; compact?: boolean };
type IconName = 'edit' | 'grip' | 'earlier' | 'later' | 'trash' | 'check' | 'close';
const storageKey = (owner: string) => `banknotenalbum:statistics-layout:v2:${owner}`;

function readLayout(owner?: string): CardId[] {
  if (!owner) return [];
  try {
    const data: unknown = JSON.parse(localStorage.getItem(storageKey(owner)) ?? 'null');
    if (!Array.isArray(data)) return [];
    return [...new Set(data.filter((id): id is CardId => typeof id === 'string' && cardIds.some(key => key === id)))];
  } catch { return []; }
}

export function useStatisticsLayout(owner?: string) {
  const initial = useMemo(() => readLayout(owner), [owner]);
  const [committed, setCommitted] = useState<{ owner: string; ids: CardId[] }>();
  const [draft, setDraft] = useState<{ owner: string; ids: CardId[] }>();
  const [error, setError] = useState('');
  const pencil = useRef<HTMLButtonElement>(null);
  // Deliberately do not migrate the old tabs or their layout. An empty list is valid.
  const saved = owner && committed?.owner === owner ? committed.ids : initial;
  const editing = Boolean(owner && draft?.owner === owner);
  const ids = owner ? (editing ? draft!.ids : saved) : [...cardIds];
  useEffect(() => { setDraft(undefined); setCommitted(undefined); setError(''); }, [owner]);
  function stop() {
    setDraft(undefined);
    setError('');
    requestAnimationFrame(() => pencil.current?.focus({ preventScroll: true }));
  }
  return {
    enabled: Boolean(owner), editing, ids, pencil, error,
    begin() { if (owner && !editing) { setError(''); setDraft({ owner, ids: saved }); } },
    save() {
      if (!owner || !editing) return;
      try { localStorage.setItem(storageKey(owner), JSON.stringify(ids)); }
      catch { setError('Layout konnte auf diesem Gerät nicht gespeichert werden.'); return; }
      setCommitted({ owner, ids });
      stop();
    },
    cancel: stop,
    change(next: (ids: CardId[]) => CardId[]) {
      if (owner && editing) setDraft(previous => previous?.owner === owner ? { owner, ids: next(previous.ids) } : previous);
    },
  };
}
type Editor = ReturnType<typeof useStatisticsLayout>;

const paths: Record<IconName, string> = {
  edit: 'M4 16l-1 5 5-1L20 8l-4-4L4 16z M14 6l4 4',
  grip: 'M9 5h.01 M15 5h.01 M9 12h.01 M15 12h.01 M9 19h.01 M15 19h.01',
  earlier: 'M6 14l6-6 6 6', later: 'M6 10l6 6 6-6',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 10v7 M14 10v7',
  check: 'M5 12l4 4L19 6', close: 'M6 6l12 12 M18 6L6 18',
};
function LayoutIcon({ name }: { name: IconName }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
    strokeWidth={name === 'grip' ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}

export function StatisticsLayoutPencil({ editor }: { editor: Editor }) {
  if (!editor.enabled) return null;
  return <button ref={editor.pencil} className="ins-layout-icon ins-layout-pencil ins-screen" type="button"
    aria-label="Statistik-Layout bearbeiten" title="Statistik-Layout bearbeiten" aria-pressed={editor.editing}
    onClick={editor.begin}><LayoutIcon name="edit"/></button>;
}
export function StatisticsLayoutActions({ editor }: { editor: Editor }) {
  const saveButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (editor.editing) saveButton.current?.focus({ preventScroll: true }); }, [editor.editing]);
  if (!editor.editing) return null;
  return <div className="ins-layout-actions ins-screen" role="group" aria-label="Layout bearbeiten" data-app-update-block>
    {editor.error && <small role="alert">{editor.error}</small>}
    <button ref={saveButton} className="ins-layout-icon ins-layout-ok" type="button" aria-label="Layout speichern" title="Layout speichern"
      onClick={editor.save}><LayoutIcon name="check"/></button>
    <button className="ins-layout-icon ins-layout-stop" type="button" aria-label="Layoutänderungen verwerfen" title="Abbrechen"
      onClick={editor.cancel}><LayoutIcon name="close"/></button>
  </div>;
}

type Slot = { id: CardId; left: number; top: number; right: number; bottom: number };
type Drag = {
  id: CardId; pointer: number; handle: HTMLButtonElement; shell: HTMLDivElement; body: HTMLDivElement;
  x: number; y: number; startX: number; startY: number; width: number; height: number;
  offsetX: number; offsetY: number; slots: Slot[]; active: boolean; frame: number; target?: CardId;
};

function reorder(order: readonly CardId[], from: CardId, to: CardId): CardId[] {
  const next = [...order];
  const origin = next.indexOf(from), target = next.indexOf(to);
  if (origin >= 0 && target >= 0 && origin !== target) {
    next.splice(origin, 1);
    next.splice(target, 0, from);
  }
  return next;
}

export function StatisticsLayoutGrid({ cards, editor }: { cards: readonly Card[]; editor: Editor }) {
  const grid = useRef<HTMLDivElement>(null);
  const add = useRef<HTMLDetailsElement>(null);
  const drag = useRef<Drag | null>(null);
  const nodes = useRef(new Map<CardId, HTMLDivElement>());
  const [preview, setPreview] = useState<{ from: CardId; to?: CardId }>();
  const [announcement, setAnnouncement] = useState('');
  const byId = new Map(cards.map(card => [card.id, card]));
  const visible = editor.ids.filter(id => byId.has(id));
  const hidden = cards.filter(card => !editor.ids.includes(card.id));
  const visual = preview?.to ? reorder(visible, preview.from, preview.to) : visible;

  function move(id: CardId, target: CardId, refocus = false) {
    editor.change(ids => reorder(ids, id, target));
    setAnnouncement(`${byId.get(id)?.title}: Position ${visible.indexOf(target) + 1} von ${visible.length}.`);
    if (refocus) requestAnimationFrame(() => nodes.current.get(id)?.querySelector<HTMLButtonElement>('.ins-layout-grip')?.focus({ preventScroll: true }));
  }
  function clearDrag() {
    const item = drag.current;
    drag.current = null;
    if (!item) return;
    cancelAnimationFrame(item.frame);
    item.shell.classList.remove('is-lifted');
    item.shell.style.removeProperty('--drag-height');
    for (const key of ['--drag-x', '--drag-y', '--drag-width']) item.body.style.removeProperty(key);
    if (item.handle.hasPointerCapture(item.pointer)) item.handle.releasePointerCapture(item.pointer);
  }
  useEffect(() => {
    if (!editor.editing) { setPreview(undefined); return; }
    const abort = () => { if (drag.current) { clearDrag(); setPreview(undefined); } };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && drag.current) { event.preventDefault(); event.stopPropagation(); abort(); }
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', abort);
    window.addEventListener('blur', abort);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', abort);
      window.removeEventListener('blur', abort);
      clearDrag();
    };
  }, [editor.editing]);

  function startDrag(event: ReactPointerEvent<HTMLButtonElement>, id: CardId) {
    const root = grid.current, shell = nodes.current.get(id);
    const body = shell?.querySelector<HTMLDivElement>('.ins-layout-card-body');
    if (!editor.editing || !root || !shell || !body || event.button !== 0 || !event.isPrimary || drag.current) return;
    const handle = event.currentTarget;
    const border = root.getBoundingClientRect(), bounds = body.getBoundingClientRect();
    const slots = visible.flatMap(slot => {
      const box = nodes.current.get(slot)?.getBoundingClientRect();
      return box ? [{ id: slot, left: box.left - border.left, top: box.top - border.top,
        right: box.right - border.left, bottom: box.bottom - border.top }] : [];
    });
    handle.setPointerCapture(event.pointerId);
    drag.current = { id, handle, shell, body, pointer: event.pointerId, x: event.clientX, y: event.clientY,
      startX: event.clientX, startY: event.clientY, offsetX: event.clientX - bounds.left, offsetY: event.clientY - bounds.top,
      width: bounds.width, height: shell.getBoundingClientRect().height, slots, active: false, frame: 0 };
  }
  function hit(item: Drag): CardId | undefined {
    const bounds = grid.current?.getBoundingClientRect();
    if (!bounds) return;
    const x = item.x - bounds.left, y = item.y - bounds.top;
    if (x < 0 || y < 0 || x > bounds.width || y > bounds.height) return;
    // Use slots from the start of the gesture, not cards already moving in the preview.
    // This prevents oscillation when a neighbouring card changes row or height.
    let distance = Infinity;
    let nearest: CardId | undefined;
    for (const slot of item.slots) {
      const d = Math.hypot(Math.max(slot.left - x, 0, x - slot.right), Math.max(slot.top - y, 0, y - slot.bottom));
      if (d < distance) { distance = d; nearest = slot.id; }
    }
    return nearest;
  }
  function position(item: Drag) {
    item.body.style.setProperty('--drag-x', `${item.x - item.offsetX}px`);
    item.body.style.setProperty('--drag-y', `${item.y - item.offsetY}px`);
    const target = hit(item);
    if (target !== item.target) { item.target = target; setPreview({ from: item.id, to: target }); }
  }
  function track(item: Drag) {
    if (drag.current !== item) return;
    const edge = Math.min(70, window.innerHeight / 6);
    const delta = item.y < edge ? item.y - edge : Math.max(0, item.y - (window.innerHeight - edge));
    if (delta) window.scrollBy({ top: Math.sign(delta) * Math.min(16, Math.ceil(Math.abs(delta) / 5)), behavior: 'instant' });
    position(item);
    item.frame = requestAnimationFrame(() => track(item));
  }
  function dragMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const item = drag.current;
    if (!item || item.pointer !== event.pointerId) return;
    item.x = event.clientX; item.y = event.clientY;
    if (item.active) return;
    if (Math.hypot(item.x - item.startX, item.y - item.startY) < 5) return;
    item.active = true;
    item.shell.style.setProperty('--drag-height', `${item.height}px`);
    item.body.style.setProperty('--drag-width', `${item.width}px`);
    item.shell.classList.add('is-lifted');
    setPreview({ from: item.id });
    track(item);
  }
  function endDrag(event: ReactPointerEvent<HTMLButtonElement>, drop: boolean) {
    const item = drag.current;
    if (!item || item.pointer !== event.pointerId) return;
    item.x = event.clientX; item.y = event.clientY;
    const target = drop && item.active ? hit(item) : undefined;
    clearDrag(); setPreview(undefined);
    if (target && target !== item.id) move(item.id, target, true);
  }

  return <>
    {editor.editing && <details ref={add} className="ins-layout-restore ins-screen" open>
      <summary>Karten hinzufügen{hidden.length ? ` (${hidden.length})` : ''}</summary>
      <div className="ins-layout-restore-list">
        {hidden.length ? hidden.map(card => <button type="button" className="ins-button" key={card.id} onClick={() => {
          editor.change(ids => ids.includes(card.id) ? ids : [...ids, card.id]);
          setAnnouncement(`${card.title} hinzugefügt.`);
          requestAnimationFrame(() => add.current?.querySelector('summary')?.focus({ preventScroll: true }));
        }}>+ {card.title}</button>) : <span>Alle Karten sind eingeblendet.</span>}
      </div>
    </details>}
    {!visible.length && !editor.editing && <div className="ins-layout-empty">
      <p>Bitte konfiguriere deine Statistik.</p>
      <button type="button" className="ins-button" onClick={editor.begin}>Statistik konfigurieren</button>
    </div>}
    <div ref={grid} className="ins-layout-grid">
      {visible.map((id, index) => {
        const card = byId.get(id)!;
        return <div key={id} ref={node => { if (node) nodes.current.set(id, node); else nodes.current.delete(id); }}
          data-ins-layout-card={id} style={preview ? { order: visual.indexOf(id) } : undefined}
          className={`ins-layout-card${card.wide ? ' ins-layout-wide' : card.compact ? ' ins-layout-compact' : ''}`}>
          <div className="ins-layout-card-body">
            {editor.editing && <div className="ins-layout-tools ins-screen">
              <button className="ins-layout-icon ins-layout-grip" type="button" aria-label={`${card.title} ziehen`} title="Karte ziehen" draggable={false}
                onPointerDown={event => startDrag(event, id)} onPointerMove={dragMove} onPointerUp={event => endDrag(event, true)}
                onPointerCancel={event => endDrag(event, false)} onLostPointerCapture={event => endDrag(event, false)}><LayoutIcon name="grip"/></button>
              <span>{card.title}</span>
              <button className="ins-layout-icon" type="button" aria-label={`${card.title} weiter nach vorn`} title="Weiter nach vorn"
                aria-disabled={!index} onClick={() => { if (index) move(id, visible[index - 1], true); }}><LayoutIcon name="earlier"/></button>
              <button className="ins-layout-icon" type="button" aria-label={`${card.title} weiter nach hinten`} title="Weiter nach hinten"
                aria-disabled={index === visible.length - 1} onClick={() => { if (index + 1 < visible.length) move(id, visible[index + 1], true); }}><LayoutIcon name="later"/></button>
              <button className="ins-layout-icon ins-layout-trash" type="button" aria-label={`${card.title} ausblenden`} title="Karte ausblenden"
                onClick={() => {
                  editor.change(ids => ids.filter(key => key !== id)); setAnnouncement(`${card.title} ausgeblendet.`);
                  requestAnimationFrame(() => add.current?.querySelector('summary')?.focus({ preventScroll: true }));
                }}><LayoutIcon name="trash"/></button>
            </div>}
            <div className="ins-layout-content">{card.content}</div>
          </div>
        </div>;
      })}
    </div>
    {editor.editing && <span className="sr-only" role="status">{announcement}</span>}
  </>;
}
