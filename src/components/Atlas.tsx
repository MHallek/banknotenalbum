import { useAlbumViewer } from '../lib/usePhotos';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { albumAreaPath, atlasAreas, atlasMapArea, mapCamera, matchesArea, overview, worldGrid, worldPolys, worldShapes, WORLD_HEIGHT, WORLD_WIDTH } from '../lib/atlas';
import { atlasPreview } from '../lib/atlas-preview';
import type { AtlasArea, Camera } from '../lib/atlas';
import { formatDenomination } from '../lib/model';
import type { CountryGroup, Note, SeriesGroup } from '../lib/model';
import { usePhotos, useThumbnail } from '../lib/usePhotos';
import { CountryFlag } from './CountryFlag';
import { Icon, PhotoImage } from './ui';
import { Vitrine } from './Vitrine';
import './Atlas.css';

const int = new Intl.NumberFormat('de-DE');
const number = (value: number) => int.format(value);
const copies = (value: number) => `${number(value)} ${value === 1 ? 'Schein' : 'Scheine'}`;
export function GlobeMark({ size = 22 }: { size?: number }) {
  return <svg className="globe-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5.2 6.5a14 14 0 0 0 13.6 0M5.2 17.5a14 14 0 0 1 13.6 0"/></svg>;
}

function AtlasFact({ area, compact = false }: { area: AtlasArea; compact?: boolean }) {
  const { detail, example, source } = atlasPreview(area.id);
  return <div className={compact ? 'atlas-fact is-compact' : 'atlas-fact'}>
    {example && <small>{example}</small>}
    <p>{detail}</p>
    {!compact && source && <a href={source.url} target="_blank" rel="noreferrer">{source.name} ↗</a>}
  </div>;
}
const shapePaths = new Map(worldPolys.map(([code, path]) => [code, path] as const));
const mapOptions = worldPolys.flatMap(([code]) => {
  const area = atlasMapArea(code);
  return area ? [area] : [];
}).sort((a, b) => a.label.localeCompare(b.label, 'de'));

function MapStage({ areas, selected, pick }: { areas: AtlasArea[]; selected?: AtlasArea; pick: (area: AtlasArea) => void }) {
  const [camera, setCamera] = useState<Camera>(overview);
  const [hover, setHover] = useState<{ area: AtlasArea; align: 'left' | 'right' } | null>(null);
  const map = useRef<HTMLDivElement>(null);
  const leaveTimer = useRef<number | undefined>(undefined);
  function clearLeave() { window.clearTimeout(leaveTimer.current); }
  function dismissHover() { clearLeave(); setHover(null); }
  function deferLeave() { clearLeave(); leaveTimer.current = window.setTimeout(() => setHover(null), 160); }
  function peek(event: PointerEvent<SVGElement>, area: AtlasArea) {
    if (event.pointerType !== 'mouse' || drag.current?.moved || event.buttons) return;
    const box = map.current?.getBoundingClientRect();
    if (!box) return;
    clearLeave();
    setHover({ area, align: event.clientX > box.left + box.width / 2 ? 'left' : 'right' });
  }
  useEffect(() => () => window.clearTimeout(leaveTimer.current), []);
  useEffect(() => {
    if (!hover) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') { window.clearTimeout(leaveTimer.current); setHover(null); } };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [hover]);
  const drag = useRef<{ id: number; startX: number; startY: number; moved: boolean; w: number; h: number; camera: Camera } | null>(null);
  const mapped = areas.filter(area => area.location);
  const byCode = useMemo(() => new Map(areas.flatMap(area => area.code ? [[area.code, area] as const] : [])), [areas]);
  const hoverPath = hover?.area.code ? shapePaths.get(hover.area.code) : undefined;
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
  function start(event: PointerEvent<SVGSVGElement>) {
    if (camera.zoom <= 1 || !event.isPrimary || event.button !== 0) return;
    const box = event.currentTarget.getBoundingClientRect();
    drag.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false, w: box.width, h: box.height, camera };
  }
  function move(event: PointerEvent<SVGSVGElement>) {
    const active = drag.current;
    if (!active || event.pointerId !== active.id) return;
    const dx = event.clientX - active.startX, dy = event.clientY - active.startY;
    if (!active.moved && Math.hypot(dx, dy) < 7) return;
    if (!active.moved) { active.moved = true; dismissHover(); event.currentTarget.setPointerCapture(event.pointerId); }
    const perPixel = Math.max(WORLD_WIDTH / active.w, WORLD_HEIGHT / active.h) / active.camera.zoom;
    setCamera(mapCamera(active.camera.x - dx * perPixel, active.camera.y - dy * perPixel, active.camera.zoom));
  }
  return <div className="atlas-stage">
    <div className="atlas-map" ref={map} tabIndex={0} role="region" aria-label="Weltkarte. Pfeiltasten verschieben, Plus und Minus zoomen, Null setzt zurück. Die Gebietsliste bietet die gleichen Einträge." onKeyDown={key}>
      <svg className={camera.zoom > 1 ? 'atlas-svg can-pan' : 'atlas-svg'} viewBox={view} aria-hidden="true" onPointerDown={start} onPointerMove={move}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => { if (!drag.current?.moved) drag.current = null; }}>
        <path className="atlas-gridline" d={worldGrid}/>
        {worldPolys.map(([code, path]) => {
          const owned = byCode.get(code);
          const area = owned ?? atlasMapArea(code);
          const level = area && area.id === selected?.id ? ' atlas-selected' : !owned ? '' : owned.metrics.copies < 4 ? ' atlas-owned atlas-one' : owned.metrics.copies < 10 ? ' atlas-owned atlas-many' : ' atlas-owned atlas-rich';
          return <path key={code} data-area={area?.id} d={path} className={`atlas-territory${level}${area ? ' is-interactive' : ''}`} fillRule="evenodd"
            onPointerEnter={area ? event => peek(event, area) : undefined} onPointerLeave={area ? deferLeave : undefined}
            onClick={area ? () => { dismissHover(); pick(area); } : undefined} />;
        })}
        {hoverPath && <g pointerEvents="none" aria-hidden="true"><path key={hover?.area.id} className="atlas-hover-shape" fillRule="evenodd" d={hoverPath} /></g>}
        {[...mapped].sort((a, b) => Number(a.id === selected?.id) - Number(b.id === selected?.id)).map(area => {
          const [x, y] = area.location!;
          const current = area.id === selected?.id;
          const r = 1 / camera.zoom;
          const hasShape = !!area.code && worldShapes.has(area.code);
          return <g key={area.id} className={current ? 'atlas-pin is-selected' : 'atlas-pin'} transform={`translate(${x} ${y})`} onClick={() => { dismissHover(); pick(area); }} onPointerEnter={event => peek(event, area)} onPointerLeave={deferLeave}>
            {current && <circle className="atlas-pin-ring" r={12 * r} />}
            <circle className="atlas-pin-center" r={(current ? 6 : hasShape ? 3.2 : 5) * r}/><circle className="atlas-hit" r={15 * r}/>
          </g>;
        })}
      </svg>
      {selected && <div className="atlas-map-selection" aria-hidden="true">
        <CountryFlag country={selected.label} />{selected.label} · {copies(selected.metrics.copies)}
      </div>}
      {hover && <aside className={`atlas-hover-card at-${hover.align}`} aria-hidden="true" onPointerEnter={clearLeave} onPointerLeave={deferLeave}>
        <strong className="country-inline"><CountryFlag country={hover.area.label} />{hover.area.label}</strong>
        <AtlasFact area={hover.area} compact />
        <p className="atlas-hover-stats">Deine Sammlung: {copies(hover.area.metrics.copies)} · {number(hover.area.series.length)} {hover.area.series.length === 1 ? 'Serie' : 'Serien'}</p>
      </aside>}
      <div className="atlas-controls" aria-label="Kartensteuerung" role="group">
        <button type="button" aria-label="Vergrößern" title="Vergrößern" disabled={camera.zoom >= 7} onClick={() => zoom(1.4)}>+</button>
        <button type="button" aria-label="Verkleinern" title="Verkleinern" disabled={camera.zoom <= 1} onClick={() => zoom(1 / 1.4)}>−</button>
        <button type="button" aria-label="Weltansicht zurücksetzen" title="Weltansicht" onClick={() => { dismissHover(); setCamera(overview); }}><GlobeMark size={19} /></button>
      </div>
    </div>
    <div className="atlas-map-footer">
      <span className="atlas-legend"><i /><i /><i /> <span>Mehr Scheine</span></span>
      {location && <button type="button" className="atlas-focus" onClick={() => { dismissHover(); setCamera(mapCamera(location[0], location[1], 4.2)); }}><span aria-hidden="true">⌖</span> Auswahl zentrieren</button>}
      <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth</a>
    </div>
  </div>;
}

function AtlasNote({ note, group, open }: { note: Note; group: SeriesGroup; open: () => void }) {
  const { ref, visible } = useThumbnail();
  const { photos } = usePhotos(visible ? note.id : undefined);
  const photo = photos?.front ?? photos?.back;
  return <button className="atlas-preview" ref={ref} type="button" aria-haspopup="dialog" onClick={open}>
    <span className="atlas-preview-photo"><PhotoImage blob={photo} alt="" />{visible && photos === null && <small>Kein Foto</small>}</span>
    <strong>{formatDenomination(note.denomination)} · {group.series.currency}</strong>
    <small>{group.series.name}{note.year ? ` · ${note.year}` : ''}</small>
  </button>;
}

export function Atlas({ countries }: { countries: CountryGroup[] }) {
  const viewer = useAlbumViewer();
  const areas = useMemo(() => atlasAreas(countries), [countries]);
  const [params, setParams] = useSearchParams();
  const id = params.get('gebiet');
  const [search, setSearch] = useState('');
  const [mobileView, setMobileView] = useState<'map' | 'list'>('map');
  const [vitrine, setVitrine] = useState<{ group: SeriesGroup; note: Note } | null>(null);
  const [expand, setExpand] = useState(false);
  const detail = useRef<HTMLElement>(null);
  const requestedPlace = id?.startsWith('iso:') ? atlasMapArea(id.slice(4)) : undefined;
  const selected = areas.find(area => area.id === id) ?? requestedPlace ?? areas.find(area => area.location) ?? areas[0];
  const mapped = areas.filter(area => area.location).length;
  const visible = areas.filter(area => matchesArea(area, search));
  const visiblePlaced = visible.filter(area => area.location);
  const visibleOther = visible.filter(area => !area.location);
  const preview = selected?.series.flatMap(group => group.notes.slice(0, 8).map(note => ({ group, note }))).slice(0, 8) ?? [];
  const showDetail = () => { detail.current?.focus({ preventScroll: true }); detail.current?.scrollIntoView({ block: 'start' }); };
  function pick(area: AtlasArea) { setParams({ gebiet: area.id }, { replace: true }); setExpand(false); }
  function surprise() {
    const rest = areas.filter(area => area.id !== selected?.id);
    if (rest.length) { pick(rest[Math.floor(Math.random() * rest.length)]); setSearch(''); }
  }
  function listRows(items: AtlasArea[]) {
    return items.map(area => <li key={area.id}><button type="button" aria-pressed={area.id === selected?.id}
      onClick={() => pick(area)}><CountryFlag country={area.label} /><span>{area.label}</span><strong>{number(area.metrics.copies)}</strong></button></li>);
  }
  return <div className="atlas-page">
    <header className="atlas-header">
      <dl className="atlas-metrics"><div><dt>Scheine</dt><dd>{number(areas.reduce((n, area) => n + area.metrics.copies, 0))}</dd></div><div><dt>Gebiete</dt><dd>{number(areas.length)}</dd></div><div><dt>Auf der Karte</dt><dd>{number(mapped)}</dd></div></dl>
      <div className="atlas-tools">
        {areas.length > 1 && <button type="button" className="btn secondary compact" onClick={surprise}><span aria-hidden="true">✦</span> Zufallsfund</button>}
        {selected && <button className="btn secondary compact atlas-detail-link" type="button" onClick={showDetail}>↓ {selected.label} ansehen</button>}
      </div>
    </header>
    <div className="atlas-mobile-tabs" role="group" aria-label="Ansicht">
      <button type="button" aria-pressed={mobileView === 'map'} onClick={() => setMobileView('map')}><GlobeMark size={18}/> Karte</button>
      <button type="button" aria-pressed={mobileView === 'list'} onClick={() => setMobileView('list')}>Länderliste</button>
    </div>
    <div className={`atlas-layout show-${mobileView}`}>
      <MapStage areas={areas} selected={selected} pick={pick} />
    </div>
    <div className={`atlas-below show-${mobileView}`}>
    {selected ? <section className="panel atlas-detail" ref={detail} tabIndex={-1} aria-label={`Auswahl: ${selected.label}`}>
      <div className="atlas-detail-head">
        <div><h2 aria-live="polite" className="country-inline"><CountryFlag country={selected.label} />{selected.label}</h2><p className="intro">{copies(selected.metrics.copies)} · {number(selected.series.length)} {selected.series.length === 1 ? 'Serie' : 'Serien'}
          {!selected.location && (selected.known ? ' · Ohne eigene Fläche auf der heutigen Karte' : ' · Land nicht eindeutig für die Karte zugeordnet')}
        </p></div>
        {selected.metrics.copies > 0 && <Link className="btn secondary" to={viewer ? `${viewer.path}/${albumAreaPath(selected.id).slice(1)}` : albumAreaPath(selected.id)}>Im Album öffnen <Icon name="arrow" size={16}/></Link>}
      </div>
      <AtlasFact area={selected} />
      {preview.length > 0 && <div className="atlas-previews" aria-label="Banknotenvorschau">{preview.map(({ group, note }) => <AtlasNote key={note.id} group={group} note={note} open={() => setVitrine({ group, note })} />)}</div>}
      {selected.series.length > 0 && <ul className="atlas-series" aria-label="Serien im ausgewählten Gebiet">{(expand ? selected.series : selected.series.slice(0, 5)).map(({ series }) => <li key={series.id}><Link to={`${viewer ? `${viewer.path}/` : "/"}?${new URLSearchParams({ gebiet: selected.id, serie: series.id })}`}>{series.name} <Icon name="arrow" size={14}/></Link></li>)}</ul>}
      {selected.series.length > 5 && <button type="button" className="btn quiet compact" onClick={() => setExpand(current => !current)}>{expand ? 'Weniger Serien' : 'Alle Serien zeigen'}</button>}
    </section> : <section className="panel empty-state atlas-empty"><GlobeMark size={34}/><h2>Deine Karte wartet auf den ersten Schein</h2>{!viewer && <Link className="btn primary" to="/neu">Schein hinzufügen</Link>}</section>}
      <aside className="panel atlas-sidebar" aria-labelledby="atlas-land-title">
        <div className="atlas-sidebar-head"><div><h2 id="atlas-land-title">Ausgabegebiete</h2></div><span className="atlas-count">{number(areas.length)}</span></div>
        <label className="atlas-country-jump"><span>Land auf der Karte wählen</span><select value={mapOptions.some(area => area.id === selected?.id) ? selected?.id ?? '' : ''}
          onChange={event => { const area = areas.find(item => item.id === event.target.value) ?? mapOptions.find(item => item.id === event.target.value); if (area) pick(area); }}>
          <option value="" disabled>Land wählen …</option>
          {mapOptions.map(area => <option key={area.id} value={area.id}>{area.label}</option>)}
        </select></label>
        <label className="search-field atlas-search"><Icon name="search" size={18} /><span className="sr-only">Ausgabegebiete filtern</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Land oder Gebiet suchen" /></label>
        {visible.length ? <div className="atlas-lands">
          {!!visiblePlaced.length && <ul aria-label="Auf der Karte">{listRows(visiblePlaced)}</ul>}
          {!!visibleOther.length && <><p className="atlas-other-title">Ohne Kartenposition</p><ul aria-label="Ohne Kartenposition">{listRows(visibleOther)}</ul></>}
        </div> : <p className="atlas-list-empty" role="status">{areas.length ? 'Keine passenden Gebiete.' : 'Hier erscheinen deine gesammelten Ausgabegebiete.'}</p>}
      </aside>
    </div>
    {vitrine && <Vitrine series={vitrine.group.series} notes={vitrine.group.notes} startId={vitrine.note.id} close={() => setVitrine(null)} />}
  </div>;
}
