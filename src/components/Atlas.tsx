import { useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { albumAreaPath, atlasAreas, mapCamera, matchesArea, overview, worldGrid, worldPolys, worldShapes, WORLD_HEIGHT, WORLD_WIDTH } from '../lib/atlas';
import type { AtlasArea, Camera } from '../lib/atlas';
import { formatDenomination } from '../lib/model';
import type { CountryGroup, Note, SeriesGroup } from '../lib/model';
import { usePhotos, useThumbnail } from '../lib/usePhotos';
import { Icon, PhotoImage } from './ui';
import { Vitrine } from './Vitrine';
import './Atlas.css';

const int = new Intl.NumberFormat('de-DE');
const number = (value: number) => int.format(value);
const copies = (value: number) => `${number(value)} ${value === 1 ? 'Schein' : 'Scheine'}`;
export function GlobeMark({ size = 22 }: { size?: number }) {
  return <svg className="globe-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5.2 6.5a14 14 0 0 0 13.6 0M5.2 17.5a14 14 0 0 1 13.6 0"/></svg>;
}

function MapStage({ areas, selected, pick }: { areas: AtlasArea[]; selected?: AtlasArea; pick: (area: AtlasArea) => void }) {
  const [camera, setCamera] = useState<Camera>(overview);
  const drag = useRef<{ id: number; startX: number; startY: number; moved: boolean; w: number; h: number; camera: Camera } | null>(null);
  const mapped = areas.filter(area => area.location);
  const byCode = new Map(mapped.filter(area => area.code).map(area => [area.code, area]));
  const zoom = (factor: number) => setCamera(current => mapCamera(current.x, current.y, current.zoom * factor));
  const pan = (dx: number, dy: number) => setCamera(current => mapCamera(current.x + dx / current.zoom, current.y + dy / current.zoom, current.zoom));
  const viewWidth = WORLD_WIDTH / camera.zoom, viewHeight = WORLD_HEIGHT / camera.zoom;
  const view = `${camera.x - viewWidth / 2} ${camera.y - viewHeight / 2} ${viewWidth} ${viewHeight}`;
  const location = selected?.location;
  function key(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    switch (event.key) {
      case 'ArrowLeft': pan(-105, 0); break;
      case 'ArrowRight': pan(105, 0); break;
      case 'ArrowUp': pan(0, -75); break;
      case 'ArrowDown': pan(0, 75); break;
      case '+': case '=': zoom(1.35); break;
      case '-': zoom(1 / 1.35); break;
      case '0': case 'Home': setCamera(overview); break;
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
    if (!active.moved) { active.moved = true; event.currentTarget.setPointerCapture(event.pointerId); }
    const perPixel = Math.max(WORLD_WIDTH / active.w, WORLD_HEIGHT / active.h) / active.camera.zoom;
    setCamera(mapCamera(active.camera.x - dx * perPixel, active.camera.y - dy * perPixel, active.camera.zoom));
  }
  return <div className="atlas-stage">
    <div className="atlas-map" tabIndex={0} role="region" aria-label="Weltkarte. Pfeiltasten verschieben, Plus und Minus zoomen, Null setzt zurück. Die Gebietsliste bietet die gleichen Einträge." onKeyDown={key}>
      <svg className={camera.zoom > 1 ? 'atlas-svg can-pan' : 'atlas-svg'} viewBox={view} aria-hidden="true" onPointerDown={start} onPointerMove={move}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => { if (!drag.current?.moved) drag.current = null; }}>
        <path className="atlas-gridline" d={worldGrid}/>
        {worldPolys.map(([code, path]) => {
          const area = byCode.get(code);
          const level = !area ? '' : area.id === selected?.id ? ' atlas-selected' : area.metrics.copies < 4 ? ' atlas-owned atlas-one' : area.metrics.copies < 10 ? ' atlas-owned atlas-many' : ' atlas-owned atlas-rich';
          return <path key={code} d={path} className={`atlas-territory${level}`} fillRule="evenodd" onClick={area ? () => pick(area) : undefined}>
            {area && <title>{area.label} · {copies(area.metrics.copies)}</title>}
          </path>;
        })}
        {[...mapped].sort((a, b) => Number(a.id === selected?.id) - Number(b.id === selected?.id)).map(area => {
          const [x, y] = area.location!;
          const current = area.id === selected?.id;
          const r = 1 / camera.zoom;
          const hasShape = !!area.code && worldShapes.has(area.code);
          return <g key={area.id} className={current ? 'atlas-pin is-selected' : 'atlas-pin'} transform={`translate(${x} ${y})`} onClick={() => pick(area)}>
            {current && <circle className="atlas-pin-ring" r={12 * r} />}
            <circle className="atlas-pin-center" r={(current ? 6 : hasShape ? 3.2 : 5) * r}/><circle className="atlas-hit" r={15 * r}/>
            <title>{area.label} · {copies(area.metrics.copies)}</title>
          </g>;
        })}
      </svg>
      {selected && <div className="atlas-map-selection" aria-hidden="true">
        <span className={location ? '' : 'not-placed'} />{selected.label} · {copies(selected.metrics.copies)}
      </div>}
      <div className="atlas-controls" aria-label="Kartensteuerung" role="group">
        <button type="button" aria-label="Vergrößern" title="Vergrößern" disabled={camera.zoom >= 7} onClick={() => zoom(1.4)}>+</button>
        <button type="button" aria-label="Verkleinern" title="Verkleinern" disabled={camera.zoom <= 1} onClick={() => zoom(1 / 1.4)}>−</button>
        <button type="button" aria-label="Weltansicht zurücksetzen" title="Weltansicht" onClick={() => setCamera(overview)}><GlobeMark size={19} /></button>
      </div>
    </div>
    <div className="atlas-map-footer">
      <span className="atlas-legend"><i /><i /><i /> <span>Mehr Scheine</span></span>
      {location && <button type="button" className="atlas-focus" onClick={() => setCamera(mapCamera(location[0], location[1], 4.2))}><span aria-hidden="true">⌖</span> Auswahl zentrieren</button>}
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
  const areas = useMemo(() => atlasAreas(countries), [countries]);
  const [params, setParams] = useSearchParams();
  const id = params.get('gebiet');
  const [search, setSearch] = useState('');
  const [mobileView, setMobileView] = useState<'map' | 'list'>('map');
  const [vitrine, setVitrine] = useState<{ group: SeriesGroup; note: Note } | null>(null);
  const [expand, setExpand] = useState(false);
  const detail = useRef<HTMLElement>(null);
  const selected = areas.find(area => area.id === id) ?? areas.find(area => area.location) ?? areas[0];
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
      onClick={() => pick(area)}><span className={`atlas-dot${area.location ? '' : ' is-other'}`} /><span>{area.label}</span><strong>{number(area.metrics.copies)}</strong></button></li>);
  }
  return <div className="atlas-page">
    <header className="atlas-header">
      <div><p className="eyebrow"><GlobeMark size={17} /> Sammlungsatlas</p><h1>Deine Banknotenwelt</h1><p className="intro">Entdecke die Ausgabegebiete deiner Sammlung. Tippe auf ein Land oder wähle es in der Liste.</p></div>
      <dl className="atlas-metrics"><div><dt>Scheine</dt><dd>{number(areas.reduce((n, area) => n + area.metrics.copies, 0))}</dd></div><div><dt>Gebiete</dt><dd>{number(areas.length)}</dd></div><div><dt>Auf der Karte</dt><dd>{number(mapped)}</dd></div></dl>
    </header>
    <div className="atlas-mobile-tabs" role="group" aria-label="Ansicht">
      <button type="button" aria-pressed={mobileView === 'map'} onClick={() => setMobileView('map')}><GlobeMark size={18}/> Karte</button>
      <button type="button" aria-pressed={mobileView === 'list'} onClick={() => setMobileView('list')}>Länderliste</button>
    </div>
    <div className={`atlas-layout show-${mobileView}`}>
      <MapStage areas={areas} selected={selected} pick={pick} />
      <aside className="panel atlas-sidebar" aria-labelledby="atlas-land-title">
        <div className="atlas-sidebar-head"><div><p className="eyebrow">Deine Sammlung</p><h2 id="atlas-land-title">Ausgabegebiete</h2></div><span className="atlas-count">{number(areas.length)}</span></div>
        <label className="search-field atlas-search"><Icon name="search" size={18} /><span className="sr-only">Ausgabegebiete filtern</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Land oder Gebiet suchen" /></label>
        {visible.length ? <div className="atlas-lands">
          {!!visiblePlaced.length && <ul aria-label="Auf der Karte">{listRows(visiblePlaced)}</ul>}
          {!!visibleOther.length && <><p className="atlas-other-title">Ohne Kartenposition</p><ul aria-label="Ohne Kartenposition">{listRows(visibleOther)}</ul></>}
        </div> : <p className="atlas-list-empty" role="status">{areas.length ? 'Keine passenden Gebiete.' : 'Hier erscheinen deine gesammelten Ausgabegebiete.'}</p>}
        {areas.length > 1 && <button type="button" className="btn secondary atlas-surprise" onClick={surprise}><span aria-hidden="true">✦</span> Zufallsfund</button>}
      </aside>
    </div>
    {selected && <button className="btn secondary compact atlas-jump" type="button" onClick={showDetail}>↓ {selected.label} ansehen</button>}
    {selected ? <section className="panel atlas-detail" ref={detail} tabIndex={-1} aria-label={`Auswahl: ${selected.label}`}>
      <div className="atlas-detail-head">
        <div><p className="eyebrow">Aktuelle Auswahl</p><h2 aria-live="polite">{selected.label}</h2><p className="intro">{copies(selected.metrics.copies)} · {number(selected.series.length)} {selected.series.length === 1 ? 'Serie' : 'Serien'}
          {!selected.location && (selected.known ? ' · Ohne eigene Fläche auf der heutigen Karte' : ' · Land nicht eindeutig für die Karte zugeordnet')}
        </p></div>
        <Link className="btn secondary" to={albumAreaPath(selected.id)}>Im Album öffnen <Icon name="arrow" size={16}/></Link>
      </div>
      <div className="atlas-previews" aria-label="Banknotenvorschau">{preview.map(({ group, note }) => <AtlasNote key={note.id} group={group} note={note} open={() => setVitrine({ group, note })} />)}</div>
      <ul className="atlas-series" aria-label="Serien im ausgewählten Gebiet">{(expand ? selected.series : selected.series.slice(0, 5)).map(({ series }) => <li key={series.id}><Link to={`/?${new URLSearchParams({ gebiet: selected.id, serie: series.id })}`}>{series.name} <Icon name="arrow" size={14}/></Link></li>)}</ul>
      {selected.series.length > 5 && <button type="button" className="btn quiet compact" onClick={() => setExpand(current => !current)}>{expand ? 'Weniger Serien' : 'Alle Serien zeigen'}</button>}
    </section> : <section className="panel empty-state atlas-empty"><GlobeMark size={34}/><h2>Deine Karte wartet auf den ersten Schein</h2><p>Nur tatsächlich gespeicherte Banknoten erscheinen hier – keine Katalogdaten und keine leeren Sammelziele.</p><Link className="btn primary" to="/neu">Schein hinzufügen</Link></section>}
    <p className="atlas-footnote">Die Karte nutzt das eingetragene Ausgabegebiet, nicht die Herkunftsnotiz. Historische und gemeinsame Ausgabegebiete bleiben in der Liste; die Karte zeigt vereinfachte moderne Referenzgrenzen.</p>
    {vitrine && <Vitrine series={vitrine.group.series} notes={vitrine.group.notes} startId={vitrine.note.id} close={() => setVitrine(null)} />}
  </div>;
}
