import { useAlbumViewer } from '../lib/usePhotos';
import { memo, useCallback, useDeferredValue, useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { initialAtlasCamera, albumAreaPath, atlasAreas, atlasMapArea, issueArea, mapCamera, matchesArea, overview, worldGrid, worldPolys, WORLD_HEIGHT, WORLD_WIDTH } from '../lib/atlas';
import { CountryFactsDialog } from './CountryFacts';
import { CatalogResults } from './Catalog';
import { catalog, catalogKinds, catalogRegions, catalogValue } from '../lib/catalog';
import { countryStory } from '../lib/country-history';
import type { AtlasArea, Camera } from '../lib/atlas';
import { de, formatDenomination, sumMetrics } from '../lib/model';
import type { CountryGroup, Note, Series, SeriesGroup } from '../lib/model';
import { usePhotos, useThumbnail } from '../lib/usePhotos';
import { CountryFlag } from './CountryFlag';
import { Icon, PhotoImage } from './ui';
import { Vitrine } from './Vitrine';
import './Atlas.css';
import { useAtlasGestures } from '../lib/useAtlasGestures';
import './AtlasExperience.css';

const int = new Intl.NumberFormat('de-DE');
const number = (value: number) => int.format(value);
const copies = (value: number) => `${number(value)} ${value === 1 ? 'Schein' : 'Scheine'}`;
export function GlobeMark({ size = 22 }: { size?: number }) {
  return <svg className="globe-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5.2 6.5a14 14 0 0 0 13.6 0M5.2 17.5a14 14 0 0 1 13.6 0"/></svg>;
}

const shapePaths = new Map(worldPolys.map(([code, path]) => [code, path] as const));
// Use the same exact geographic IDs for the map, catalog and collection. An
// unmapped issuer (e.g. the euro area) remains selectable, without merging it
// into a present-day country.
const mapOptions = new Map(worldPolys.flatMap(([code]) => {
  const area = atlasMapArea(code);
  return area ? [[area.id, area] as const] : [];
}));
const catalogCountries = new Map<string, Set<string>>();
const catalogOptions = new Map<string, AtlasArea>();
for (const { country } of catalog) {
  const area = issueArea(country);
  let option = catalogOptions.get(area.id);
  if (!option) {
    option = { ...area, originals: [], series: [], metrics: sumMetrics([]) };
    catalogOptions.set(area.id, option);
    catalogCountries.set(area.id, new Set());
  }
  const labels = catalogCountries.get(area.id)!;
  if (!labels.has(country)) { labels.add(country); option.originals.push(country); }
}
const noCatalogCountries: ReadonlySet<string> = new Set();
const filterKeys = ['q', 'region', 'art', 'wert', 'land', 'alle', 'seite', 'steckbrief'] as const;
type Filter = 'q' | 'region' | 'art' | 'wert';

// Panning changes the SVG viewBox, not the country paths or their handlers.
const MapTerritories = memo(function MapTerritories({ byCode, selectedId, peek, deferLeave }: {
  byCode: ReadonlyMap<string, AtlasArea>; selectedId?: string;
  peek: (event: PointerEvent<SVGElement>, area: AtlasArea) => void; deferLeave: () => void;
}) {
  return worldPolys.map(([code, path]) => {
    const owned = byCode.get(code);
    const area = owned ?? atlasMapArea(code);
    const level = area && area.id === selectedId ? ' atlas-selected' : !owned ? '' : owned.metrics.copies < 4 ? ' atlas-owned atlas-one' : owned.metrics.copies < 10 ? ' atlas-owned atlas-many' : ' atlas-owned atlas-rich';
    return <path key={code} data-area={area?.id} d={path} className={`atlas-territory${level}${area ? ' is-interactive' : ''}`} fillRule="evenodd"
      onPointerEnter={area ? event => peek(event, area) : undefined} onPointerLeave={area ? deferLeave : undefined} />;
  });
});

function MapStage({ areas, selected, pick }: { areas: AtlasArea[]; selected?: AtlasArea; pick: (area: AtlasArea) => void }) {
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
    // A hidden container may not have a usable width on mount. Watch only
    // until the first real layout, never for later resizes or rotation.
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
  const hoverPath = hover?.area.code && hover.area.id !== selected?.id ? shapePaths.get(hover.area.code) : undefined;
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
  return <div className="atlas-stage">
    <div className="atlas-map" ref={map} tabIndex={0} role="region" aria-label="Weltkarte. Pfeiltasten verschieben, Plus und Minus zoomen, Null setzt zurück. Über die Auswahl erreichst du auch Gebiete ohne eigene Kartenfläche." onKeyDown={key}>
      <svg className={camera.zoom > 1 ? 'atlas-svg can-pan' : 'atlas-svg'} viewBox={view} aria-hidden="true" {...gestures.bindings}>
        <path className="atlas-gridline" d={worldGrid}/>
        <MapTerritories byCode={byCode} selectedId={selected?.id} peek={peek} deferLeave={deferLeave} />
        {hoverPath && <g pointerEvents="none" aria-hidden="true"><path key={hover?.area.id} className="atlas-hover-shape" fillRule="evenodd" d={hoverPath} /></g>}
      </svg>
      {hover && <aside className={`atlas-hover-card at-${hover.align}`} aria-hidden="true" onPointerEnter={clearLeave} onPointerLeave={deferLeave}>
        <strong className="country-inline"><CountryFlag country={hover.area.label} />{hover.area.label}</strong>
        <p className="atlas-hover-stats">Deine Sammlung: {copies(hover.area.metrics.copies)} · {number(hover.area.series.length)} {hover.area.series.length === 1 ? 'Serie' : 'Serien'}</p>
      </aside>}
    </div>
    <div className="atlas-map-footer">
      <span className="atlas-legend"><i /><i /><i /> <span>Mehr Scheine</span></span>
      {location && <button type="button" className="atlas-focus" onClick={() => { dismissHover(); setCamera(mapCamera(location[0], location[1], 4.2)); }}><span aria-hidden="true">⌖</span> Auswahl zentrieren</button>}
      <div className="atlas-controls" aria-label="Kartensteuerung" role="group">
        <button type="button" aria-label="Vergrößern" title="Vergrößern" disabled={camera.zoom >= 7} onClick={() => zoom(1.4)}>+</button>
        <button type="button" aria-label="Verkleinern" title="Verkleinern" disabled={camera.zoom <= 1} onClick={() => zoom(1 / 1.4)}>−</button>
        <button type="button" aria-label="Weltansicht zurücksetzen" title="Weltansicht" onClick={() => { dismissHover(); setCamera(overview); }}><GlobeMark size={19} /></button>
      </div>
    </div>
  </div>;
}

function AtlasNote({ note, group, open }: { note: Note; group: SeriesGroup; open: () => void }) {
  const { ref, visible } = useThumbnail();
  const { photos } = usePhotos(visible ? note.id : undefined);
  const photo = photos?.front ?? photos?.back;
  return <button className="atlas-preview" ref={ref} type="button" aria-haspopup="dialog" onClick={open}>
    <span className="atlas-preview-photo">
      <PhotoImage blob={photo} alt="" lazy />
      {visible && photos === null && <small>Kein Foto</small>}
    </span>
    <span className="atlas-preview-caption">
      <strong>{formatDenomination(note.denomination)} · {group.series.currency}</strong>
      <small>{group.series.name}{note.year ? ` · ${note.year}` : ''}</small>
    </span>
  </button>;
}

export function Atlas({ countries, series, notes }: { countries: CountryGroup[]; series: Series[]; notes: Note[] }) {
  const viewer = useAlbumViewer();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const deferredQuery = useDeferredValue(query);
  const region = params.get('region') ?? '';
  const kind = params.get('art') ?? '';
  const value = params.get('wert') ?? '';
  const legacyCountry = params.get('land') ?? '';
  const id = params.get('gebiet') || (legacyCountry ? issueArea(legacyCountry).id : '');
  const areas = useMemo(() => atlasAreas(countries), [countries]);
  const [vitrine, setVitrine] = useState<{ group: SeriesGroup; note: Note } | null>(null);
  const [storyArea, setStoryArea] = useState<string>();
  const summary = useRef<HTMLHeadingElement>(null);
  const areaSelect = useRef<HTMLSelectElement>(null);
  const pendingJump = useRef<string | undefined>(undefined);
  const options = useMemo(() => {
    const result = new Map([...mapOptions, ...catalogOptions]);
    for (const area of areas) result.set(area.id, area);
    return result;
  }, [areas]);
  const optionGroups = useMemo(() => {
    const rows = [...options.values()].sort((a, b) => de.compare(a.label, b.label));
    return [
      ['In deiner Sammlung', rows.filter(area => area.metrics.copies > 0)],
      ['Weitere Länder und Gebiete', rows.filter(area => !area.metrics.copies && mapOptions.has(area.id))],
      ['Ohne eigene Kartenfläche', rows.filter(area => !area.metrics.copies && !mapOptions.has(area.id))],
    ] as const;
  }, [options]);
  const selected = options.get(id) ?? (id.startsWith('iso:') ? atlasMapArea(id.slice(4)) : undefined);
  const areaId = selected?.id;
  // Keep the old alias-based country filter on bookmarked catalog URLs.
  const selectedCountries = areaId && !legacyCountry ? catalogCountries.get(areaId) ?? noCatalogCountries : undefined;
  const filters = useMemo(() => ({ query: deferredQuery, region, kind, value, countries: selectedCountries, country: legacyCountry }),
    [deferredQuery, region, kind, value, selectedCountries, legacyCountry]);
  const searchAreas = useMemo(() => !selected && deferredQuery.trim() ? [...options.values()]
    .filter(area => matchesArea(area, deferredQuery)).sort((a, b) => de.compare(a.label, b.label)).slice(0, 5) : [],
    [selected, deferredQuery, options]);
  const hasFilters = Boolean(query.trim() || region || kind || value.trim() || legacyCountry);
  const showResults = Boolean(selected || hasFilters || params.get('alle') === '1');
  const invalidAmount = Boolean(value.trim() && !catalogValue(value));

  function jumpToResults() {
    const heading = document.getElementById('catalog-results');
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'start' });
  }
  function jumpToArea() {
    summary.current?.focus({ preventScroll: true });
    summary.current?.scrollIntoView({ block: 'start' });
  }
  useEffect(() => {
    if (areaId && pendingJump.current === areaId) {
      pendingJump.current = undefined;
      jumpToArea();
    }
  }, [areaId]);

  function pick(area?: AtlasArea, jump = false) {
    pendingJump.current = jump ? area?.id : undefined;
    const next = new URLSearchParams(params);
    for (const key of filterKeys) next.delete(key);
    next.delete('jahr');
    if (area) next.set('gebiet', area.id);
    else next.delete('gebiet');
    if (next.toString() !== params.toString()) setParams(next, { replace: true });
    if (jump && area?.id === areaId) {
      pendingJump.current = undefined;
      jumpToArea();
    }
  }
  function changeFilter(key: Filter, nextValue: string) {
    const next = new URLSearchParams(params);
    if (nextValue) next.set(key, nextValue); else next.delete(key);
    next.delete('seite');
    next.delete('steckbrief');
    setParams(next, { replace: true });
  }
  function clearFilters() {
    const next = new URLSearchParams(params);
    for (const key of filterKeys) next.delete(key);
    if (areaId) next.set('gebiet', areaId);
    setParams(next, { replace: true });
  }
  function paginate(page: number) {
    const next = new URLSearchParams(params);
    if (page > 1) next.set('seite', String(page)); else next.delete('seite');
    setParams(next, { replace: true });
  }
  const preview = selected?.series.flatMap(group => group.notes.slice(0, 8).map(note => ({ group, note }))).slice(0, 8) ?? [];

  return <div className="atlas-page" role="region" aria-label="Weltkarte und Banknotenausgaben">
    <div className="atlas-layout">
      <aside className="panel atlas-sidebar" aria-labelledby="atlas-land-title">
        <div className="atlas-sidebar-head"><h2 id="atlas-land-title">Ausgabegebiete</h2></div>
        <label className="atlas-country-jump"><span>Land oder Ausgabegebiet</span>
          <select ref={areaSelect} value={selected?.id ?? ''} onChange={event => pick(options.get(event.target.value))}>
            <option value="">Alle Ausgabegebiete</option>
            {selected && !options.has(selected.id) && <option value={selected.id}>{selected.label}</option>}
            {optionGroups.map(([label, items]) => items.length > 0 && <optgroup key={label} label={label}>
              {items.map(area => <option key={area.id} value={area.id}>{area.label}</option>)}
            </optgroup>)}
          </select>
        </label>
        <div className="atlas-country-jump">
          <label htmlFor="atlas-catalog-search">Banknotenausgaben suchen</label>
          <div className="search-field atlas-search"><Icon name="search" size={18} /><input id="atlas-catalog-search" type="search" value={query} maxLength={100}
            onChange={event => changeFilter('q', event.target.value)} onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && showResults) { event.preventDefault(); jumpToResults(); }
            }} placeholder="Land, Währung, Serie, Motiv …" /></div>
        </div>
        {searchAreas.length > 0 && <ul className="atlas-quick-areas" aria-label="Passende Ausgabegebiete">
          {searchAreas.map(area => <li key={area.id}><button type="button" onClick={() => pick(area, true)}>
            <CountryFlag country={area.label} /><span>{area.label}</span><Icon name="arrow" size={14} />
          </button></li>)}
        </ul>}
        <details className="atlas-extra-filters">
          <summary>Weitere Suchfilter{(region || kind || value.trim()) && <span aria-label="aktiv"> · aktiv</span>}</summary>
          <div className="atlas-filter-fields">
            <label className="atlas-country-jump"><span>Nennwert</span><input inputMode="decimal" value={value} maxLength={30}
              onChange={event => changeFilter('wert', event.target.value)} aria-invalid={invalidAmount} placeholder="z. B. 20 oder 0,5" /></label>
            <label className="atlas-country-jump"><span>Kontinent</span><select value={region} onChange={event => changeFilter('region', event.target.value)}>
              <option value="">Alle Kontinente</option>{catalogRegions.map(row => <option key={row}>{row}</option>)}
            </select></label>
            <label className="atlas-country-jump"><span>Art der Ausgabe</span><select value={kind} onChange={event => changeFilter('art', event.target.value)}>
              <option value="">Alle Arten</option>{Object.entries(catalogKinds).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
            </select></label>
          </div>
        </details>
        <div className="atlas-sidebar-actions">
          {showResults ? <button className="btn secondary compact" type="button" onClick={jumpToResults}>Zu den Ausgaben <span aria-hidden="true">↓</span></button>
            : <button className="btn secondary compact" type="button" onClick={() => setParams({ alle: '1' }, { replace: true })}>Alle Ausgaben zeigen</button>}
          {hasFilters && <button className="btn quiet compact" type="button" onClick={clearFilters}>Filter zurücksetzen</button>}
        </div>
      </aside>
      <MapStage areas={areas} selected={selected} pick={area => pick(area, true)} />
    </div>
    {selected && <section className="panel atlas-detail" aria-labelledby="atlas-area-title">
      <div className="atlas-detail-head">
        <div><h2 id="atlas-area-title" ref={summary} tabIndex={-1} className="country-inline"><CountryFlag country={selected.label} />{selected.label}</h2>
          <p className="intro">In der Sammlung: {copies(selected.metrics.copies)} · {number(selected.series.length)} {selected.series.length === 1 ? 'Serie' : 'Serien'}
            {!mapOptions.has(selected.id) && ' · Ohne eigene Fläche auf der Weltkarte'}
          </p>
        </div>
        <div className="atlas-selection-actions">
          {countryStory(selected.id) && <button className="btn secondary compact" type="button" aria-haspopup="dialog" onClick={() => setStoryArea(selected.id)}>Banknotengeschichte</button>}
          {selected.metrics.copies > 0 && <Link className="btn secondary compact" to={`${viewer?.path ?? ''}${albumAreaPath(selected.id)}`}>Im Album öffnen <Icon name="arrow" size={16}/></Link>}
          <button type="button" className="btn quiet compact" onClick={() => { pick(); areaSelect.current?.focus(); }} aria-label="Gebietsauswahl aufheben">×</button>
        </div>
      </div>
    </section>}
    {showResults && <CatalogResults key={areaId ?? 'all'} series={series} notes={notes} filters={filters} areaLabel={selected?.label}
      requested={Number(params.get('seite') ?? 1)} invalidAmount={invalidAmount} onPage={paginate}
      openCountry={selected ? undefined : country => pick(options.get(issueArea(country).id), true)} />}
    {selected && selected.series.length > 0 && <details className="panel atlas-detail atlas-owned-notes" key={selected.id}>
      <summary>Scheine und Serien aus der Sammlung</summary>
      {preview.length > 0 && <div className="atlas-previews" aria-label="Banknotenvorschau">{preview.map(({ group, note }) => <AtlasNote key={note.id} group={group} note={note} open={() => setVitrine({ group, note })} />)}</div>}
      <ul className="atlas-series" aria-label="Serien im ausgewählten Gebiet">{selected.series.map(({ series: row }) => <li key={row.id}>
        <Link to={`${viewer ? `${viewer.path}/` : '/'}?${new URLSearchParams({ gebiet: selected.id, serie: row.id })}`}>{row.name} <Icon name="arrow" size={14}/></Link>
      </li>)}</ul>
    </details>}
    {selected && storyArea === selected.id && <CountryFactsDialog country={selected.label} areaId={selected.id} close={() => setStoryArea(undefined)} />}
    {vitrine && <Vitrine series={vitrine.group.series} notes={vitrine.group.notes} startId={vitrine.note.id} close={() => setVitrine(null)} />}
  </div>;
}
