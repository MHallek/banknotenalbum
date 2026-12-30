import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import './StatisticsLayout.css';

const defaults = {
  overview: ['copies', 'progress', 'value', 'goals', 'quality-preview', 'more'],
  analysis: ['chart', 'ranking', 'insights'],
  stock: ['coverage', 'inventory', 'open-goals'],
  quality: ['quality'],
} as const;
type Area = keyof typeof defaults;
type AreaLayout = { order: string[]; hidden: string[] };
type Layout = Partial<Record<Area, AreaLayout>>;
type IconName = 'edit' | 'grip' | 'earlier' | 'later' | 'trash' | 'check' | 'close';
type Card = { id: string; title: string; content: ReactNode; wide?: boolean; available?: boolean };
const storageKey = (owner: string) => `banknotenalbum:statistics-layout:v1:${owner}`;

function normalize(area: Area, input?: unknown): AreaLayout {
  const expected: readonly string[] = defaults[area];
  const source = input && typeof input === 'object' ? input as Partial<AreaLayout> : {};
  const accepted = (keys: unknown) => Array.isArray(keys)
    ? [...new Set(keys.filter((id): id is string => typeof id === 'string' && expected.includes(id)))] : [];
  return { order: [...new Set([...accepted(source.order), ...expected])], hidden: accepted(source.hidden) };
}
function readLayout(owner?: string): Layout {
  if (!owner) return {};
  try {
    const data: unknown = JSON.parse(localStorage.getItem(storageKey(owner)) ?? 'null');
    if (!data || typeof data !== 'object') return {};
    const result: Layout = {};
    for (const area of Object.keys(defaults) as Area[]) result[area] = normalize(area, (data as Layout)[area]);
    return result;
  } catch { return {}; }
}

export function useStatisticsLayout(owner?: string) {
  const initial = useMemo(() => readLayout(owner), [owner]);
  const [committed, setCommitted] = useState<{ owner: string; value: Layout }>();
  const [draft, setDraft] = useState<{ owner: string; value: Layout }>();
  const [error, setError] = useState('');
  const pencil = useRef<HTMLButtonElement>(null);
  const saved = owner && committed?.owner === owner ? committed.value : initial;
  const editing = Boolean(owner && draft?.owner === owner);
  const current = editing ? draft!.value : saved;
  useEffect(() => { setDraft(undefined); setCommitted(undefined); setError(''); }, [owner]);
  function stop() {
    setDraft(undefined);
    setError('');
    requestAnimationFrame(() => pencil.current?.focus());
  }
  return {
    enabled: Boolean(owner), editing, pencil, error,
    begin() { if (owner && !editing) { setError(''); setDraft({ owner, value: saved }); } },
    save() {
      if (!owner || !editing) return;
      try {
        localStorage.setItem(storageKey(owner), JSON.stringify(current));
      } catch {
        setError('Layout konnte auf diesem Gerät nicht gespeichert werden. Deine Änderungen sind noch nicht übernommen.');
        return;
      }
      setCommitted({ owner, value: current });
      stop();
    },
    cancel: stop,
    get: (area: Area) => normalize(area, current[area]),
    change(area: Area, next: AreaLayout) {
      if (owner && editing) setDraft(previous => previous?.owner === owner
        ? { owner, value: { ...previous.value, [area]: normalize(area, next) } } : previous);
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

type Drag = { id: string; pointer: number; handle: HTMLButtonElement; x: number; y: number; startX: number; startY: number; target?: string; highlighted?: boolean; frame: number };

export function StatisticsLayoutGrid({ area, cards, editor, active }: { area: Area; cards: readonly Card[]; editor: Editor; active: boolean }) {
  const editing = editor.editing && active;
  const layout = editor.get(area);
  const grid = useRef<HTMLDivElement>(null);
  const restore = useRef<HTMLDetailsElement>(null);
  const drag = useRef<Drag | null>(null);
  const [marked, setMarked] = useState<{ from: string; to?: string }>();
  const [announcement, setAnnouncement] = useState('');
  const byId = new Map(cards.map(card => [card.id, card]));
  const available = (id: string) => byId.has(id) && byId.get(id)?.available !== false;
  const visible = layout.order.filter(id => available(id) && !layout.hidden.includes(id));
  const hidden = layout.order.filter(id => byId.has(id) && layout.hidden.includes(id));
  function move(from: string, to: string) {
    if (!editing || from === to || !visible.includes(from) || !visible.includes(to)) return;
    const order = [...layout.order];
    const toIndex = order.indexOf(to);
    order.splice(order.indexOf(from), 1);
    order.splice(toIndex, 0, from);
    editor.change(area, { ...layout, order });
    setAnnouncement(`${byId.get(from)?.title}: Position ${visible.indexOf(to) + 1} von ${visible.length}.`);
  }
  function clearDrag() {
    const item = drag.current;
    drag.current = null;
    if (!item) return;
    cancelAnimationFrame(item.frame);
    if (item.handle.hasPointerCapture(item.pointer)) item.handle.releasePointerCapture(item.pointer);
  }
  useEffect(() => {
    if (!editing) { clearDrag(); setMarked(undefined); }
    return clearDrag;
  }, [editing]);

  function findTarget(item: Drag) {
    const node = document.elementFromPoint(item.x, item.y)?.closest<HTMLElement>('[data-ins-layout-card]');
    const target = node && node.parentElement === grid.current ? node.dataset.insLayoutCard : undefined;
    const to = target === item.id ? undefined : target;
    if (!item.highlighted || to !== item.target) {
      item.highlighted = true;
      item.target = to;
      setMarked(previous => previous?.from === item.id && previous?.to === to ? previous : { from: item.id, to });
    }
  }
  function startDrag(event: ReactPointerEvent<HTMLButtonElement>, id: string) {
    if (!editing || event.button !== 0 || !event.isPrimary || drag.current) return;
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    drag.current = { id, handle, pointer: event.pointerId, x: event.clientX, y: event.clientY,
      startX: event.clientX, startY: event.clientY, frame: 0 };
  }
  function dragMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const item = drag.current;
    if (!item || item.pointer !== event.pointerId) return;
    item.x = event.clientX; item.y = event.clientY;
    if (!item.frame && Math.hypot(item.x - item.startX, item.y - item.startY) < 5) return;
    findTarget(item);
    if (!item.frame) {
      const scroll = () => {
        if (drag.current !== item) return;
        const step = item.y < 70 ? -Math.ceil(Math.max(0, 70 - item.y) / 6)
          : item.y > window.innerHeight - 110 ? Math.ceil((item.y - (window.innerHeight - 110)) / 7) : 0;
        if (step) { window.scrollBy(0, step); findTarget(item); }
        item.frame = requestAnimationFrame(scroll);
      };
      item.frame = requestAnimationFrame(scroll);
    }
  }
  function endDrag(event: ReactPointerEvent<HTMLButtonElement>, commit: boolean) {
    const item = drag.current;
    if (!item || item.pointer !== event.pointerId) return;
    const target = item.target;
    clearDrag();
    setMarked(undefined);
    if (commit && target) move(item.id, target);
  }
  function hide(id: string) {
    editor.change(area, { ...layout, hidden: [...layout.hidden, id] });
    setAnnouncement(`${byId.get(id)?.title} ausgeblendet.`);
    requestAnimationFrame(() => restore.current?.querySelector('summary')?.focus({ preventScroll: true }));
  }
  return <>
    <div className={`ins-layout-grid ins-layout-${area}`} ref={grid}>
      {visible.map((id, index) => {
        const card = byId.get(id)!;
        return <div key={id} data-ins-layout-card={id} className={`ins-layout-card${card.wide ? ' ins-layout-wide' : ''}${marked?.from === id ? ' is-dragging' : ''}${marked?.to === id ? ' is-drop-target' : ''}`}>
          {editing && <div className="ins-layout-tools ins-screen" role="group" aria-label={`${card.title} anordnen`}>
            <button className="ins-layout-icon ins-layout-grip" type="button" tabIndex={-1} aria-label={`${card.title} ziehen`} title="Zum Verschieben ziehen"
              onPointerDown={event => startDrag(event, id)} onPointerMove={dragMove} onPointerUp={event => endDrag(event, true)}
              onPointerCancel={event => endDrag(event, false)} onLostPointerCapture={event => endDrag(event, false)}><LayoutIcon name="grip"/></button>
            <span>{card.title}</span>
            <button className="ins-layout-icon" type="button" aria-label={`${card.title} weiter nach vorn`} title="Weiter nach vorn"
              aria-disabled={!index} onClick={() => { if (index) move(id, visible[index - 1]); }}><LayoutIcon name="earlier"/></button>
            <button className="ins-layout-icon" type="button" aria-label={`${card.title} weiter nach hinten`} title="Weiter nach hinten"
              aria-disabled={index === visible.length - 1} onClick={() => { if (index + 1 < visible.length) move(id, visible[index + 1]); }}><LayoutIcon name="later"/></button>
            <button className="ins-layout-icon ins-layout-trash" type="button" aria-label={`${card.title} ausblenden`} title="Karte ausblenden"
              onClick={() => hide(id)}><LayoutIcon name="trash"/></button>
          </div>}
          {card.content}
        </div>;
      })}
    </div>
    {active && !visible.length && <p className="ins-layout-empty ins-muted">{hidden.length ? 'In diesem Bereich sind Karten ausgeblendet.' : 'Für diese Auswahl sind keine Karten verfügbar.'}</p>}
    {editing && <>
      <details ref={restore} className="ins-layout-restore ins-screen">
        <summary>Karten einblenden{hidden.length ? ` (${hidden.length})` : ''}</summary>
        <div className="ins-layout-restore-list">
          {hidden.map(id => <button type="button" className="ins-button" key={id} onClick={() => {
            editor.change(area, { ...layout, hidden: layout.hidden.filter(key => key !== id) });
            setAnnouncement(`${byId.get(id)?.title} eingeblendet.`);
            requestAnimationFrame(() => restore.current?.querySelector('summary')?.focus({ preventScroll: true }));
          }}>{byId.get(id)?.title}</button>)}
          <button type="button" className="ins-button" onClick={() => {
            editor.change(area, normalize(area)); setAnnouncement('Standardlayout für diesen Bereich wiederhergestellt.');
          }}>Standard für diesen Bereich</button>
        </div>
      </details>
      <span className="sr-only" role="status">{announcement}</span>
    </>}
  </>;
}
