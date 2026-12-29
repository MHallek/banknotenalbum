import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { analytics, bucketLabel, distribution, emptyScope, newNotePath, nextScope, percent, scoped, selectedNotes } from '../lib/analytics';
import type { Bin, Bucket, DataRow, Facet, Facets, Scope } from '../lib/analytics';
import { issueArea } from '../lib/atlas';
import type { PhotoRef } from '../lib/collection-tools';
import { formatEur, labelKey } from '../lib/model';
import type { CountryGroup, Note, SeriesGroup } from '../lib/model';
import { catalogCoverage, dataQuality, extraMetrics, localDay, previousVisit, qualityLabels } from '../lib/statistics-tools';
import type { Quality, Visit } from '../lib/statistics-tools';
import { useAlbumViewer } from '../lib/usePhotos';
import { albumPath } from './ui';
import { Bins, DestinationMenu, fmt, Goals, ProgressRing, QualityResults, Ranking, RowsTable, SectionHead } from './StatisticsParts';
import type { Destination, OpenNote } from './StatisticsParts';
import { CollectionInsights } from './CollectionInsights';
import { Vitrine } from './Vitrine';
import './Statistics.css';

const stamp = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
const compactMoney = new Intl.NumberFormat('de-DE', { notation: 'compact', style: 'currency', currency: 'EUR', maximumFractionDigits: 1 });
const decimalYear = new Intl.NumberFormat('de-DE', { useGrouping: false, maximumFractionDigits: 1 });
const facetLabels: Record<Facet, string> = { decade: 'Druckjahr', condition: 'Zustand', value: 'Schätzwert' };
const keys = Object.keys(facetLabels) as Facet[];
const qualityKeys = Object.keys(qualityLabels) as Quality[];
const wide = '(min-width: 736px)';
const pointer = '(hover: hover) and (pointer: fine)';

function useVisit(owner: string | undefined, offline: boolean, current: Visit) {
  const [state, setState] = useState<{ previous?: Visit; stored: boolean }>();
  const initial = useRef(false);
  const key = owner ? `banknotenalbum.statistik.v1:${owner}` : '';
  useEffect(() => {
    if (!key || offline) return;
    const last = previousVisit(key);
    let stored = Boolean(last);
    if (!last || last.at <= current.at) {
      try { localStorage.setItem(key, JSON.stringify(current)); stored = true; } catch { /* Local storage may be unavailable. */ }
    }
    if (!initial.current) {
      initial.current = true;
      setState({ previous: last, stored });
    }
  }, [key, offline, current]);
  return state;
}

function Delta({ value, unit = 'count' }: { value: number | bigint | undefined; unit?: 'count' | 'points' | 'money' }) {
  if (value === undefined) return null;
  const positive = value > 0, negative = value < 0;
  const text = unit === 'money' ? formatEur(value) : `${fmt(Number(value))}${unit === 'points' ? ' Pp.' : ''}`;
  return <small className="ins-delta" data-compare={positive ? 'up' : negative ? 'down' : 'flat'}><span className="sr-only">Seit letztem Besuch: </span>{positive ? '+' : ''}{text}</small>;
}

function Money({ cents }: { cents: bigint }) {
  const exact = formatEur(cents);
  if (exact.length <= 15) return <>{exact}</>;
  return <><span className="sr-only">{exact}</span><span aria-hidden="true" className="ins-money-exact">{exact}</span><span aria-hidden="true" title={exact} className="ins-money-short">{compactMoney.format(Number(cents) / 100)}</span></>;
}

function printView() {
  const original = document.title;
  const title = `banknotenalbum-statistik-${localDay()}`;
  function restore() { if (document.title === title) document.title = original; }
  window.addEventListener('afterprint', restore, { once: true });
  document.title = title;
  try { window.print(); } finally { window.setTimeout(restore, 1500); }
}

export function StatisticsStatus({ error, retry }: { error?: boolean; retry?: () => void }) {
  return <div className="ins-page" aria-busy={!error}>
    <div className="ins-toolbar"><h1 className="ins-title">Statistik</h1></div>
    {error ? <section className="ins-surface ins-empty" role="alert"><h2>Statistik konnte nicht geladen werden</h2><p>Prüfe deine Verbindung und versuche es erneut.</p><button type="button" className="ins-button" onClick={retry}>Erneut versuchen</button></section>
      : <><p role="status" className="sr-only">Statistik wird geladen …</p><div className="ins-kpis" aria-hidden="true">{[0, 1, 2, 3].map(n => <div className="ins-kpi ins-shimmer" key={n}/>)}</div><div className="ins-surface ins-shimmer ins-sk-goals" aria-hidden="true"/><div className="ins-chart-grid" aria-hidden="true"><div className="ins-shimmer ins-sk-chart"/><div className="ins-shimmer ins-sk-chart"/></div><div className="ins-surface ins-shimmer ins-sk-chart" aria-hidden="true"/></>}
  </div>;
}

export function Statistics({ countries, loadedAt, photoRefs, owner, offline = false }: {
  countries: CountryGroup[]; loadedAt: number; photoRefs: readonly PhotoRef[]; owner?: string; offline?: boolean;
}) {
  const viewer = useAlbumViewer();
  const readOnly = Boolean(viewer);
  const [rawScope, setScope] = useState<Scope>(emptyScope);
  const [facets, setFacets] = useState<Facets>({});
  const [filtersOpen, setFiltersOpen] = useState(() => window.matchMedia(wide).matches);
  const [shortcuts, setShortcuts] = useState(true);
  const [qualityView, setQualityView] = useState<Quality>();
  const [destination, setDestination] = useState<Destination>();
  const [vitrine, setVitrine] = useState<{ group: SeriesGroup; id: string; notes: readonly Note[] }>();
  const filterTrigger = useRef<HTMLButtonElement>(null);
  const qualityTriggers = useRef<Partial<Record<Quality, HTMLButtonElement | null>>>({});
  const country = countries.find(item => item.key === rawScope.country);
  const currency = country?.currencies.find(item => item.key === rawScope.currency);
  const series = currency?.series.find(item => item.series.id === rawScope.series)?.series;
  const scope = useMemo<Scope>(() => ({ country: country?.key ?? '', currency: currency?.key ?? '', series: series?.id ?? '' }), [country, currency, series]);
  const global = useMemo(() => analytics(countries, emptyScope, {}), [countries]);
  const data = useMemo(() => scope.country || keys.some(key => facets[key] !== undefined) ? analytics(countries, scope, facets) : global, [countries, scope, facets, global]);
  const notes = useMemo(() => selectedNotes(data.notes, facets), [data.notes, facets]);
  const groupIndex = useMemo(() => new Map(data.groups.map(group => [group.series.id, group])), [data.groups]);
  const charts = useMemo(() => Object.fromEntries(keys.map(key => [key, distribution(selectedNotes(data.notes, facets, key), key)])) as Record<Facet, Bin[]>, [data.notes, facets]);
  const quality = useMemo(() => dataQuality(notes, photoRefs), [notes, photoRefs]);
  const extras = useMemo(() => extraMetrics(notes), [notes]);
  // Catalog coverage uses actual ownership across the album, not its exemplar filters.
  const catalogArea = country ? issueArea(country.label).label : '';
  const coverage = useMemo(() => catalogCoverage(global.groups, catalogArea), [global.groups, catalogArea]);
  const current = useMemo<Visit>(() => ({ copies: global.matched.copies, series: global.seriesWithCopies, goal: percent(global.metrics.owned, global.metrics.total) ?? null,
    cents: global.matched.valued ? String(global.matched.cents) : null, at: loadedAt }), [global, loadedAt]);
  const visit = useVisit(readOnly ? undefined : owner, offline, current);
  const level = series ? 3 : currency ? 2 : country ? 1 : 0;
  const { matched, metrics } = data;
  const hierarchy = [country && { label: country.label, remove: () => setScope(emptyScope) }, currency && { label: currency.label, remove: () => setScope({ ...scope, currency: '', series: '' }) }, series && { label: series.name, remove: () => setScope({ ...scope, series: '' }) }];
  const facetKeys = keys.filter(key => facets[key] !== undefined);
  const activeCount = level + facetKeys.length;
  const last = activeCount || offline ? undefined : visit?.previous;
  const deltaPct = current.goal !== null && last?.goal != null ? current.goal - last.goal : undefined;
  const deltaMoney = current.cents !== null && last?.cents != null ? BigInt(current.cents) - BigInt(last.cents) : undefined;
  const filterNames = [...hierarchy.flatMap(item => item ? [item.label] : []), ...facetKeys.map(key => bucketLabel(key, facets[key]!))];
  const reset = () => { setScope(emptyScope); setFacets({}); setQualityView(undefined); };
  function pick(kind: Facet, value: Bucket) { setFacets(state => ({ ...state, [kind]: state[kind] === value ? undefined : value })); }
  function drill(key: string) { setScope(nextScope(scope, key)); window.requestAnimationFrame(() => filterTrigger.current?.scrollIntoView({ block: 'nearest' })); }
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!countries.length || e.defaultPrevented || e.repeat || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey
        || document.querySelector('dialog[open]')) return;
      const key = e.key.toLowerCase();
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('.site-more[open]') || (key !== 'escape' && target?.closest('input, textarea, select, [contenteditable]'))) return;
      if (key === 'escape' && filtersOpen) {
        setFiltersOpen(false);
        if (document.activeElement instanceof HTMLElement && document.activeElement.closest('.ins-filter')) filterTrigger.current?.focus();
      } else if (shortcuts && window.matchMedia(pointer).matches && key === 'f') {
        e.preventDefault(); setFiltersOpen(!filtersOpen); filterTrigger.current?.focus();
      } else if (shortcuts && window.matchMedia(pointer).matches && key === 'r' && activeCount) {
        e.preventDefault(); setScope(emptyScope); setFacets({}); setQualityView(undefined);
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [activeCount, filtersOpen, countries.length, shortcuts]);

  function seriesLink(id: string) { return `${viewer?.path ?? ''}${albumPath(id)}`; }
  const openNote: OpenNote = (note, pool) => {
    const group = groupIndex.get(note.seriesId);
    if (group) setVitrine({ group, id: note.id, notes: pool.filter(item => item.seriesId === note.seriesId) });
  };
  function openContext(title: string, targetScope: Scope, targetFacets: Facets, pool: readonly Note[], groups: readonly SeriesGroup[], denom?: string) {
    const prefix = viewer?.path ?? '';
    const time = new URLSearchParams();
    const region = countries.find(item => item.key === targetScope.country);
    if (region) time.set('land', region.key);
    if (targetFacets.decade !== undefined) time.set('dekade', String(targetFacets.decade));
    const links = [{ label: 'Zeitmaschine', to: `${prefix}/zeitmaschine${time.size ? `?${time}` : ''}` }];
    const area = region ? new URLSearchParams({ gebiet: issueArea(region.label).id }) : undefined;
    links.push({ label: 'Weltkarte', to: `${prefix}/karte${area ? `?${area}` : ''}` });
    const album = new URLSearchParams();
    if (targetScope.series || groups.length === 1) album.set('serie', targetScope.series || groups[0].series.id);
    if (!album.has('serie') && region) album.set('land', region.key);
    links.push({ label: album.has('serie') ? 'Serie im Album' : 'Album', to: album.has('serie') ? seriesLink(album.get('serie')!) : `${prefix}/${album.size ? `?${album}` : ''}` });
    if (!readOnly && denom && targetScope.series) links.push({ label: 'Schein hinzufügen', to: newNotePath(targetScope.series, denom) });
    setDestination({ title, links, notes: pool });
  }
  function openBin(kind: Facet, bin: Bin) {
    const applied = { ...facets, [kind]: bin.key };
    const pool = selectedNotes(data.notes, applied);
    const found = new Set(pool.map(note => note.seriesId));
    const groups = found.size ? data.groups.filter(group => found.has(group.series.id)) : data.groups;
    const firstArea = groups[0] ? labelKey(groups[0].series.country) : '';
    const region = !scope.country && firstArea && groups.every(group => labelKey(group.series.country) === firstArea) ? countries.find(item => item.key === firstArea) : undefined;
    openContext(bin.label, region ? { ...scope, country: region.key } : scope, applied, pool, groups);
  }
  function openRow(row: DataRow) {
    const target = nextScope(scope, row.key);
    const groups = scoped(countries, target).groups;
    const pool = selectedNotes(groups.flatMap(group => group.notes), facets).filter(note => !row.denomination || note.denomination === row.denomination);
    openContext(row.label, target, facets, pool, groups, row.metrics.total && !row.metrics.owned ? row.denomination : undefined);
  }
  function discover() {
    if (notes.length) openNote(notes[Math.floor(Math.random() * notes.length)], notes);
  }
  function closeQuality() {
    const trigger = qualityView ? qualityTriggers.current[qualityView] : undefined;
    setQualityView(undefined);
    trigger?.focus();
  }
  const noAlbum = !countries.length;
  const canShowChanges = !readOnly && !offline && !activeCount && visit?.stored;
  return <><div className="ins-page ins-report">
    <div className="ins-toolbar">
      <div className="ins-titleline">
        {readOnly ? <h2 className="ins-title">Statistik</h2> : <h1 className="ins-title">Statistik</h1>}
        <p className="ins-stamp">{offline ? 'Offline-Stand' : 'Datenstand'} · <time dateTime={new Date(loadedAt).toISOString()}>{stamp.format(loadedAt)}</time></p>
      </div>
      {!readOnly && !noAlbum && <button type="button" className="ins-button ins-screen" onClick={printView} title="Die aktuelle Auswahl im Druckdialog als PDF speichern">Ansicht exportieren</button>}
    </div>
    {noAlbum ? <section className="ins-surface ins-empty"><h2>Das Album ist noch leer</h2><p>Mit dem ersten Schein oder Sammelziel entsteht hier deine Auswertung.</p>
      {!readOnly && <div className="ins-actions"><Link className="ins-button" to="/neu">Ersten Schein hinzufügen</Link>{!offline && <Link className="ins-button" to="/serie/neu">Sammelziel anlegen</Link>}</div>}</section> : <>
      <section className={`ins-filter ins-screen${filtersOpen ? ' is-open' : ''}`} aria-label="Filter und Auswahl">
        <div className="ins-line ins-filter-top">
          <button type="button" className="ins-button ins-filter-toggle" ref={filterTrigger} aria-expanded={filtersOpen} aria-controls="ins-filter-options" onClick={() => setFiltersOpen(!filtersOpen)}>Filter{activeCount > 0 && <span className="ins-badge" aria-label={`${activeCount} aktiv`}>{activeCount}</span>} <span className="ins-chevron" aria-hidden="true"/></button>
          <p className="ins-status" role="status">{fmt(matched.copies)} von {fmt(metrics.copies)} Exemplaren im gewählten Bereich</p>
          {activeCount > 0 && <button type="button" className="ins-button" onClick={() => { filterTrigger.current?.focus(); reset(); }}>Zurücksetzen</button>}
        </div>
        {activeCount > 0 && <div className="ins-tokens" aria-label="Aktive Filter">
          {hierarchy.map((item, i) => item && <button key={i} type="button" className="ins-chip" aria-label={`${item.label}: Filter entfernen`} onClick={() => { filterTrigger.current?.focus(); item.remove(); }}>{item.label} <span aria-hidden="true">×</span></button>)}
          {facetKeys.map(key => <button key={key} type="button" className="ins-chip" aria-label={`${facetLabels[key]}: Filter entfernen`} onClick={() => { filterTrigger.current?.focus(); pick(key, facets[key]!); }}>{bucketLabel(key, facets[key]!)} <span aria-hidden="true">×</span></button>)}
        </div>}
        <div id="ins-filter-options" className="ins-filter-fields" hidden={!filtersOpen}>
          <label><span>Ausgabegebiet</span><select aria-label="Ausgabegebiet" value={scope.country} onChange={event => setScope({ ...emptyScope, country: event.target.value })}><option value="">Alle Gebiete</option>{countries.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>
          <label><span>Währung / Epoche</span><select aria-label="Währung / Epoche" disabled={!country} value={scope.currency} onChange={event => setScope({ ...scope, currency: event.target.value, series: '' })}><option value="">{country ? 'Alle Währungen / Epochen' : 'Gebiet wählen'}</option>{country?.currencies.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>
          <label><span>Serie</span><select aria-label="Serie" disabled={!currency} value={scope.series} onChange={event => setScope({ ...scope, series: event.target.value })}><option value="">{currency ? 'Alle Serien' : 'Währung wählen'}</option>{currency?.series.map(item => <option key={item.series.id} value={item.series.id}>{item.series.name}</option>)}</select></label>
          <details className="ins-shortcuts">
            <summary>Tastenkürzel</summary>
            <div className="ins-shortcuts-body"><span>{shortcuts ? <><kbd>F</kbd> Filter · <kbd>Esc</kbd> Schließen · <kbd>R</kbd> Zurücksetzen</> : <><kbd>Esc</kbd> Schließen · Buchstabenkürzel aus</>}</span><button type="button" className="ins-shortcuts-switch" onClick={() => setShortcuts(!shortcuts)}>{shortcuts ? 'F/R ausschalten' : 'F/R einschalten'}</button></div>
          </details>
        </div>
      </section>
      <p className="ins-print-only">{filterNames.length ? `Filter: ${filterNames.join(' · ')}` : 'Gesamte Sammlung'} · {fmt(matched.copies)} von {fmt(metrics.copies)} Exemplaren im gewählten Bereich</p>
      <section className="ins-overview" aria-label="Auf einen Blick">
        <div className="ins-line"><SectionHead title="Auf einen Blick" text={canShowChanges ? (last ? `Seit deinem letzten Besuch am ${stamp.format(last.at)} · auf diesem Gerät.` : 'Erster Stand gespeichert · nur auf diesem Gerät.') : undefined}/>
          <button className="ins-button ins-screen" type="button" disabled={!notes.length} title={notes.length ? 'Zufälliges Exemplar aus dieser Auswahl' : 'Keine Exemplare in dieser Auswahl'} onClick={discover} aria-haspopup="dialog"><span aria-hidden="true">⤨ </span>Zufallsfund</button></div>
        <div className="ins-kpis">
          <dl className="ins-kpi"><dt>Exemplare</dt><dd className="ins-kpi-num">{fmt(matched.copies)}</dd>{last && <dd><Delta value={current.copies - last.copies}/></dd>}
            {extras.years && <dd className="ins-kpi-detail"><details><summary>Druckjahre</summary><p>{extras.years.oldest}–{extras.years.newest}<br/>Median: {decimalYear.format(extras.years.median)}<br/>{fmt(extras.years.count)} datiert</p></details></dd>}</dl>
          <dl className="ins-kpi ins-kpi-goal"><dt>Sammelziel</dt><dd className="ins-kpi-num">{metrics.total ? `${fmt(metrics.owned)} / ${fmt(metrics.total)}` : '–'}</dd>{deltaPct !== undefined && <dd><Delta value={deltaPct} unit="points"/></dd>}<dd className="ins-ring-box"><span className="sr-only">{metrics.total ? `${percent(metrics.owned, metrics.total)} Prozent belegt` : 'Kein Soll'}</span><ProgressRing owned={metrics.owned} total={metrics.total}/></dd></dl>
          <dl className="ins-kpi"><dt>Schätzwert</dt><dd className="ins-kpi-num">{matched.valued ? <Money cents={matched.cents}/> : '–'}</dd>{deltaMoney !== undefined && <dd><Delta value={deltaMoney} unit="money"/></dd>}
            {extras.value && <dd className="ins-kpi-detail"><details><summary>Wertdetails</summary><p>Summe: {formatEur(matched.cents)}<br/>{fmt(extras.value.count)} bewertet<br/>Median: {formatEur(extras.value.median)}<br/>{extras.value.q1 === undefined || extras.value.q3 === undefined ? 'Quartile ab 4 Werten' : `P25 / P75: ${formatEur(extras.value.q1)} / ${formatEur(extras.value.q3)}`}</p></details></dd>}</dl>
          <dl className="ins-kpi"><dt>Serien mit Exemplaren</dt><dd className="ins-kpi-num">{fmt(data.seriesWithCopies)}</dd>{last && <dd><Delta value={current.series - last.series}/></dd>}</dl>
        </div>
        {notes.length > 0 && <div className="ins-quality"><span className="ins-muted">Datenqualität</span>{qualityKeys.some(key => quality[key].length) ? qualityKeys.filter(key => quality[key].length).map(key => <button type="button" className="ins-chip" ref={node => { qualityTriggers.current[key] = node; }} key={key} aria-controls={qualityView === key ? 'ins-quality-results' : undefined} aria-expanded={qualityView === key} onClick={() => {
          if (qualityView === key) document.querySelector<HTMLElement>('.ins-result-head')?.focus(); else setQualityView(key);
        }}><strong>{fmt(quality[key].length)}</strong> {qualityLabels[key]} <span className="ins-screen" aria-hidden="true">↓</span></button>) : <span>Alles vollständig erfasst – super.</span>}</div>}
        {!matched.copies && <div className="ins-empty-inline"><p>{facetKeys.length ? 'Keine Exemplare passen zu allen Filtern.' : 'In diesem Bereich sind noch keine Scheine eingetragen.'}</p>{facetKeys.length ? <button type="button" className="ins-button ins-screen" onClick={() => setFacets({})}>Diagrammfilter zurücksetzen</button> : !readOnly && <Link className="ins-button ins-screen" to={series ? `/neu?${new URLSearchParams({ serie: series.id })}` : '/neu'}>Ersten Schein hinzufügen</Link>}</div>}
      </section>
      <Goals groups={data.groups} complete={data.complete} targets={data.targets} readOnly={readOnly || offline} seriesLink={seriesLink}/>
      {!!coverage.total && <section className="ins-surface ins-catalog" aria-label="Katalogabdeckung"><div><h2>Katalogabdeckung{catalogArea ? ` · ${catalogArea}` : ''}</h2><p><strong>{fmt(coverage.owned)} / {fmt(coverage.total)}</strong> erfasste Nennwerte im Album <span className="ins-muted">· je Ausgabe gezählt, ohne Übersichtsgruppen</span></p></div>
        <progress max={coverage.total} value={coverage.owned} aria-label="Abdeckung bekannter Katalognennwerte"/>
        {!readOnly && <Link className="ins-button ins-screen" to={catalogArea ? `/katalog?${new URLSearchParams({ land: catalogArea })}` : '/katalog'}>Weltkatalog öffnen ↗</Link>}</section>}
      <section className="ins-surface" aria-label="Verteilung"><SectionHead title="Verteilung" text="Balken filtern die Exemplare. Der Pfeil öffnet passende Ansichten."/>
        <div className="ins-chart-grid">
          {([['decade', 'Druckjahre'], ['condition', 'Zustand'], ['value', 'Wertverteilung']] as const).map(([key, title]) => <section className="ins-chart" key={key} aria-label={title}><h3>{title}</h3><Bins key={`${key}:${scope.country}:${scope.currency}:${scope.series}`} bins={charts[key]} kind={key} active={facets[key]} choose={value => pick(key, value)} open={bin => openBin(key, bin)}/></section>)}
          <section className="ins-chart" aria-label="Ranking"><h3>Ranking · Top 5</h3><Ranking rows={data.rows} level={level} drill={drill} open={openRow}/></section>
        </div>
      </section>
      <CollectionInsights notes={notes} groupIndex={groupIndex} openNote={openNote}/>
      {qualityView && <div id="ins-quality-results"><QualityResults key={qualityView} kind={qualityView} notes={quality[qualityView]} groupIndex={groupIndex} openNote={openNote} close={closeQuality}/></div>}
      <RowsTable key={JSON.stringify([scope, facets])} rows={data.rows} level={level} drill={drill} open={openRow} readOnly={readOnly} seriesLink={seriesLink}/>
      <p className="ins-footnote">Pro Serie zählt jeder Soll-Nennwert einmal. Zustand, Druckjahr und Schätzwert filtern Exemplare, nicht den Zielstand. Null Euro zählt als Bewertung. Die Katalogabdeckung ist ein Abgleich mit dem integrierten Katalog, keine weltweite Vollständigkeit.</p>
    </>}
    {destination && <DestinationMenu target={destination} close={() => setDestination(undefined)} groupIndex={groupIndex} openNote={openNote}/>}
  </div>
    {vitrine && <Vitrine key={vitrine.id} series={vitrine.group.series} notes={vitrine.notes} startId={vitrine.id} close={() => setVitrine(undefined)}/> }
  </>;
}
