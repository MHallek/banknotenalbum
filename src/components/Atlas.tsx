import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent } from 'react';
import { atlasMapArea, initialAtlasCamera, mapCamera, overview, worldGrid, worldPolys, WORLD_HEIGHT, WORLD_WIDTH } from '../lib/atlas';
import type { AtlasArea, Camera } from '../lib/atlas';
import { useAtlasGestures } from '../lib/useAtlasGestures';
import { CountryFlag } from './CountryFlag';
import './Atlas.css';
import './AtlasExperience.css';

const int = new Intl.NumberFormat('de-DE');
const number = (value: number) => int.format(value);
const copies = (value: number) => `${number(value)} ${value === 1 ? 'Schein' : 'Scheine'}`;
export function GlobeMark({ size = 22 }: { size?: number }) {
  return <svg className="globe-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5.2 6.5a14 14 0 0 0 13.6 0M5.2 17.5a14 14 0 0 1 13.6 0"/></svg>;
}

const shapePaths = new Map(worldPolys.map(([code, path]) => [code, path] as const));
const mapOptions = new Map(worldPolys.flatMap(([code]) => {
  const area = atlasMapArea(code);
  return area ? [[area.id, area] as const] : [];
}));
const noMatches: ReadonlySet<string> = new Set();

export function atlasSelection(id: string) { return mapOptions.get(id); }

const MapTerritories = memo(function MapTerritories({ byCode, selectedId, matches, peek, deferLeave }: {
  byCode: ReadonlyMap<string, AtlasArea>; selectedId?: string; matches: ReadonlySet<string>;
  peek: (event: PointerEvent<SVGElement>, area: AtlasArea) => void; deferLeave: () => void;
}) {
  return worldPolys.map(([code, path]) => {
    const owned = byCode.get(code);
    const area = owned ?? mapOptions.get(`iso:${code}`);
    const level = area && area.id === selectedId ? ' atlas-selected' : !owned ? '' : owned.metrics.copies < 4 ? ' atlas-owned atlas-one' : owned.metrics.copies < 10 ? ' atlas-owned atlas-many' : ' atlas-owned atlas-rich';
    return <path key={code} data-area={area?.id} d={path} className={`atlas-territory${level}${area && matches.has(area.id) ? ' atlas-match' : ''}${area ? ' is-interactive' : ''}`} fillRule="evenodd"
      onPointerEnter={area ? event => peek(event, area) : undefined} onPointerLeave={area ? deferLeave : undefined} />;
  });
});

export function AlbumMap({ areas, selected, matches = noMatches, pick }: {
  areas: AtlasArea[]; selected?: AtlasArea; matches?: ReadonlySet<string>;
  pick: (area: AtlasArea) => void;
}) {
  const [camera, setCamera] = useState<Camera>(overview);
  const [hover, setHover] = useState<{ area: AtlasArea; align: 'left' | 'right' } | null>(null);
  const map = useRef<HTMLDivElement>(null);
  const initialCameraSet = useRef(false);
  useLayoutEffect(() => {
    const stage = map.current;
    if (!stage || initialCameraSet.current) return;
    function setFirstFrame(width: number) {
      if (width <= 0 || initialCameraSet.current) return false;
      initialCameraSet.current = true;
      setCamera(initialAtlasCamera(areas, width));
      return true;
    }
    if (setFirstFrame(stage.getBoundingClientRect().width)) return;
    const observer = new ResizeObserver(() => {
      if (setFirstFrame(stage.getBoundingClientRect().width)) observer.disconnect();
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [areas]);
  const leaveTimer = useRef<number | undefined>(undefined);
  const clearLeave = useCallback(() => { window.clearTimeout(leaveTimer.current); }, []);
  function dismissHover() { clearLeave(); setHover(null); }
  const deferLeave = useCallback(() => { clearLeave(); leaveTimer.current = window.setTimeout(() => setHover(null), 160); }, [clearLeave]);
  useEffect(() => { setHover(null); return () => window.clearTimeout(leaveTimer.current); }, [areas]);
  useEffect(() => {
    if (!hover) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') { window.clearTimeout(leaveTimer.current); setHover(null); } };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [hover]);

  const byCode = useMemo(() => new Map(areas.flatMap(area => area.code ? [[area.code, area] as const] : [])), [areas]);
  const hoverPath = hover?.area.code && hover.area.id !== selected?.id && !matches.has(hover.area.id) ? shapePaths.get(hover.area.code) : undefined;
  const zoom = (factor: number) => { dismissHover(); setCamera(current => mapCamera(current.x, current.y, current.zoom * factor)); };
  const pan = (dx: number, dy: number) => { dismissHover(); setCamera(current => mapCamera(current.x + dx / current.zoom, current.y + dy / current.zoom, current.zoom)); };
  const viewWidth = WORLD_WIDTH / camera.zoom, viewHeight = WORLD_HEIGHT / camera.zoom;
  const view = `${camera.x - viewWidth / 2} ${camera.y - viewHeight / 2} ${viewWidth} ${viewHeight}`;
  const location = selected?.location;
  function key(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    switch (event.key) {
      case 'ArrowLeft': pan(-105, 0); break;
      case 'ArrowRight': pan(105, 0); break;
      case 'ArrowUp': pan(0, -75); break;
      case 'ArrowDown': pan(0, 75); break;
      case '+': case '=': zoom(1.35); break;
      case '-': zoom(1 / 1.35); break;
      case '0': case 'Home': dismissHover(); setCamera(overview); break;
      default: return;
    }
    event.preventDefault();
  }
  const gestures = useAtlasGestures(camera, setCamera, dismissHover, id => {
    const area = areas.find(item => item.id === id) ?? mapOptions.get(id);
    if (area) pick(area);
  });
  const { active } = gestures;
  const peek = useCallback((event: PointerEvent<SVGElement>, area: AtlasArea) => {
    if (event.pointerType !== 'mouse' || active.current.size || event.buttons) return;
    const box = map.current?.getBoundingClientRect();
    if (!box) return;
    clearLeave();
    setHover({ area, align: event.clientX > box.left + box.width / 2 ? 'left' : 'right' });
  }, [active, clearLeave]);
  return <div className="atlas-page album-atlas"><div className="atlas-stage">
    <div className="atlas-map" ref={map} tabIndex={0} role="region" aria-label="Weltkarte. Pfeiltasten verschieben, Plus und Minus zoomen, Null setzt zurück. Die Länderauswahl steht auch unter der Karte zur Verfügung." onKeyDown={key}>
      <svg className={camera.zoom > 1 ? 'atlas-svg can-pan' : 'atlas-svg'} viewBox={view} aria-hidden="true" {...gestures.bindings}>
        <path className="atlas-gridline" d={worldGrid}/>
        <MapTerritories byCode={byCode} selectedId={selected?.id} matches={matches} peek={peek} deferLeave={deferLeave} />
        {hoverPath && <g pointerEvents="none" aria-hidden="true"><path key={hover?.area.id} className="atlas-hover-shape" fillRule="evenodd" d={hoverPath} /></g>}
      </svg>
      {hover && <aside className={`atlas-hover-card at-${hover.align}`} aria-hidden="true" onPointerEnter={clearLeave} onPointerLeave={deferLeave}>
        <strong className="country-inline"><CountryFlag country={hover.area.label} />{hover.area.label}</strong>
        <p className="atlas-hover-stats">Deine Sammlung: {copies(hover.area.metrics.copies)} · {number(hover.area.series.length)} {hover.area.series.length === 1 ? 'Serie' : 'Serien'}</p>
      </aside>}
    </div>
    <div className="atlas-map-footer">
      <div className="album-atlas-actions">
        {matches.size > 1 && <span className="album-atlas-matches"><i aria-hidden="true" /> Motivtreffer</span>}
        {!matches.size && <span className="atlas-legend"><i /><i /><i /> <span>Mehr Scheine</span></span>}
      </div>
      {location && <button type="button" className="atlas-focus" onClick={() => { dismissHover(); setCamera(mapCamera(location[0], location[1], 4.2)); }}><span aria-hidden="true">⌖</span> Auswahl zentrieren</button>}
      <div className="atlas-controls" aria-label="Kartensteuerung" role="group">
        <button type="button" aria-label="Vergrößern" title="Vergrößern" disabled={camera.zoom >= 7} onClick={() => zoom(1.4)}>+</button>
        <button type="button" aria-label="Verkleinern" title="Verkleinern" disabled={camera.zoom <= 1} onClick={() => zoom(1 / 1.4)}>−</button>
        <button type="button" aria-label="Weltansicht zurücksetzen" title="Weltansicht" onClick={() => { dismissHover(); setCamera(overview); }}><GlobeMark size={19} /></button>
      </div>
    </div>
  </div></div>;
}
