import { StatisticsLayoutActions, StatisticsLayoutGrid, StatisticsLayoutPencil, useStatisticsLayout } from './StatisticsLayout';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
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
import { Bins, DestinationMenu, fmt, Goals, QualityResults, Ranking, RowsTable, SectionHead } from './StatisticsParts';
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
const sections = [['overview', 'Übersicht'], ['analysis', 'Auswertungen'], ['stock', 'Sammlungsbestand'], ['quality', 'Datenqualität']] as const;
type StatsTab = (typeof sections)[number][0];
const chartOptions: readonly [Facet, string][] = [['decade', 'Druckjahre'], ['condition', 'Erhaltungszustand'], ['value', 'Schätzwert']];
const issueTitle: Record<Quality, string> = { year: 'Druckjahr fehlt', condition: 'Zustand fehlt', value: 'Schätzwert fehlt', photo: 'Foto fehlt' };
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
      : <><p role="status" className="sr-only">Statistik wird geladen …</p><div className="ins-shimmer ins-sk-filter" aria-hidden="true"/><div className="ins-shimmer ins-sk-tabs" aria-hidden="true"/><div className="ins-kpis" aria-hidden="true">{[0, 1, 2].map(n => <div className="ins-kpi ins-shimmer" key={n}/>)}</div><div className="ins-surface ins-shimmer ins-sk-goals" aria-hidden="true"/></>}
  </div>;
}

export function Statistics({ countries, loadedAt, photoRefs, owner, offline = false }: {
  countries: CountryGroup[]; loadedAt: number; photoRefs: readonly PhotoRef[]; owner?: string; offline?: boolean;
}) {
  const viewer = useAlbumViewer();
  const readOnly = Boolean(viewer);
  const layoutEditor = useStatisticsLayout(readOnly ? undefined : owner);
  const [rawScope, setScope] = useState<Scope>(emptyScope);
  const [facets, setFacets] = useState<Facets>({});
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [tab, setTab] = useState<StatsTab>('overview');
  const [chart, setChart] = useState<Facet>('decade');
  const [allGoals, setAllGoals] = useState(false);
  const [goalsRevision, setGoalsRevision] = useState(0);
  const tabsId = useId();
  const tabButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const goalsTarget = useRef<HTMLDivElement>(null);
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
  const bins = useMemo(() => tab === 'analysis' ? distribution(selectedNotes(data.notes, facets, chart), chart) : [], [data.notes, facets, chart, tab]);
  const chartTitle = chartOptions.find(([key]) => key === chart)?.[1] ?? 'Druckjahre';
  const quality = useMemo(() => dataQuality(notes, photoRefs), [notes, photoRefs]);
  const issues = qualityKeys.reduce((sum, key) => sum + quality[key].length, 0);
  const affected = useMemo(() => new Set(qualityKeys.flatMap(key => quality[key].map(note => note.id))).size, [quality]);
  const hasNotes = notes.length > 0;
  const extras = useMemo(() => extraMetrics(notes), [notes]);
  // Catalog coverage uses actual ownership across the album, not its exemplar filters.
  const catalogArea = country ? issueArea(country.label).label : '';
  const coverage = useMemo(() => catalogCoverage(global.groups, catalogArea), [global.groups, catalogArea]);
  const current = useMemo<Visit>(() => ({ copies: global.matched.copies, series: global.seriesWithCopies, goal: percent(global.metrics.owned, global.metrics.total) ?? null,
    cents: global.matched.valued ? String(global.matched.cents) : null, at: loadedAt }), [global, loadedAt]);
  const visit = useVisit(readOnly ? undefined : owner, offline, current);
  const level = series ? 3 : currency ? 2 : country ? 1 : 0;
  const { matched, metrics } = data;
  const goalPercent = percent(metrics.owned, metrics.total);
  const hierarchy = [country && { label: country.label, remove: () => setScope(emptyScope) }, currency && { label: currency.label, remove: () => setScope({ ...scope, currency: '', series: '' }) }, series && { label: series.name, remove: () => setScope({ ...scope, series: '' }) }];
  const facetKeys = keys.filter(key => facets[key] !== undefined);
  const activeCount = level + facetKeys.length;
  const last = activeCount || offline ? undefined : visit?.previous;
  const deltaPct = current.goal !== null && last?.goal != null ? current.goal - last.goal : undefined;
  const deltaMoney = current.cents !== null && last?.cents != null ? BigInt(current.cents) - BigInt(last.cents) : undefined;
  const filterNames = [...hierarchy.flatMap(item => item ? [item.label] : []), ...facetKeys.map(key => bucketLabel(key, facets[key]!))];
  const reset = () => { setScope(emptyScope); setFacets({}); setQualityView(undefined); };
  function pick(kind: Facet, value: Bucket) { setFacets(state => ({ ...state, [kind]: state[kind] === value ? undefined : value })); }
  function drill(key: string) { setScope(nextScope(scope, key)); goTo('stock'); }
  function panelProps(key: StatsTab) {
    return { className: 'ins-view', id: `${tabsId}-${key}-panel`, role: 'tabpanel', tabIndex: 0, hidden: tab !== key, 'aria-labelledby': `${tabsId}-${key}-tab` };
  }
  function goTo(key: StatsTab, focusGoals = false) {
    setTab(key);
    window.requestAnimationFrame(() => {
      const target = (focusGoals ? goalsTarget.current : null) ?? document.getElementById(`${tabsId}-${key}-panel`);
      target?.focus();
    });
  }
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
  function closeQuality() {
    const trigger = qualityView ? qualityTriggers.current[qualityView] : undefined;
    setQualityView(undefined);
    if (trigger) trigger.focus();
    else document.getElementById(`${tabsId}-quality-panel`)?.focus();
  }
  const noAlbum = !countries.length;
  const canShowChanges = !readOnly && !offline && !activeCount && visit?.stored;
  return <><div className={`ins-page ins-report${layoutEditor.editing ? ' ins-layout-editing' : ''}`}>
    <div className="ins-toolbar">
      <div className="ins-titleline">
        <div className="ins-layout-heading">{readOnly ? <h2 className="ins-title">Statistik</h2> : <h1 className="ins-title">Statistik</h1>}{!noAlbum && <StatisticsLayoutPencil editor={layoutEditor}/>}</div>
        <p className="ins-stamp">{offline ? 'Offline-Stand' : 'Datenstand'} · <time dateTime={new Date(loadedAt).toISOString()}>{stamp.format(loadedAt)}</time></p>
      </div>
      {!readOnly && !noAlbum && <div className="ins-actions ins-screen"><button type="button" className="ins-button" onClick={printView} title="Den aktuellen Statistikbereich als PDF speichern">Ansicht exportieren</button></div>}
    </div>
    {noAlbum ? <section className="ins-surface ins-empty"><h2>Das Album ist noch leer</h2><p>Mit dem ersten Schein oder Sammelziel entsteht hier deine Auswertung.</p>
      {!readOnly && <div className="ins-actions"><Link className="ins-button" to="/neu">Ersten Schein hinzufügen</Link>{!offline && <Link className="ins-button" to="/serie/neu">Sammelziel anlegen</Link>}</div>}</section> : <>
      <section className={`ins-filter ins-screen${filtersOpen ? ' is-open' : ''}`} aria-label="Filter und Auswahl">
        <div className="ins-line ins-filter-top">
          <button type="button" className="ins-button ins-filter-toggle" ref={filterTrigger} aria-expanded={filtersOpen} aria-controls="ins-filter-options" onClick={() => setFiltersOpen(!filtersOpen)}>Filter{activeCount > 0 && <span className="ins-badge" aria-label={`${activeCount} aktiv`}>{activeCount}</span>} <span className="ins-chevron" aria-hidden="true"/></button>
          <div className="ins-filter-context ins-muted"><strong>{[country?.label ?? 'Alle Gebiete', currency?.label, series?.name ?? 'Alle Serien'].filter(Boolean).join(' · ')}</strong>
            {activeCount > 0 && <span role="status">{fmt(matched.copies)} von {fmt(metrics.copies)} Exemplaren im gewählten Bereich</span>}</div>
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
      <p className="ins-print-only">{sections.find(([key]) => key === tab)?.[1]} · {filterNames.length ? `Filter: ${filterNames.join(' · ')}` : 'Gesamte Sammlung'} · {fmt(matched.copies)} von {fmt(metrics.copies)} Exemplaren im gewählten Bereich</p>
      <div className="ins-section-tabs ins-screen" role="tablist" aria-label="Statistikbereiche">
        {sections.map(([key, label], index) => <button key={key} ref={node => { tabButtons.current[index] = node; }}
          id={`${tabsId}-${key}-tab`} type="button" role="tab" aria-selected={tab === key} tabIndex={tab === key ? 0 : -1}
          aria-controls={`${tabsId}-${key}-panel`} onClick={() => setTab(key)} onKeyDown={event => {
            const next = event.key === 'ArrowRight' ? (index + 1) % sections.length : event.key === 'ArrowLeft' ? (index + sections.length - 1) % sections.length
              : event.key === 'Home' ? 0 : event.key === 'End' ? sections.length - 1 : undefined;
            if (next === undefined) return;
            event.preventDefault();
            tabButtons.current[next]?.focus();
          }}>{label}</button>)}
      </div>
      {!matched.copies && <div className="ins-empty-inline"><p>{facetKeys.length ? 'Keine Exemplare passen zu allen Filtern.' : 'In diesem Bereich sind noch keine Scheine eingetragen.'}</p>{facetKeys.length ? <button type="button" className="ins-button ins-screen" onClick={() => setFacets({})}>Diagrammfilter zurücksetzen</button> : !readOnly && <Link className="ins-button ins-screen" to={series ? `/neu?${new URLSearchParams({ serie: series.id })}` : '/neu'}>Ersten Schein hinzufügen</Link>}</div>}
      <div {...panelProps('overview')}>
        <section className="ins-overview" aria-label="Auf einen Blick">
        <StatisticsLayoutGrid area="overview" active={tab === 'overview'} editor={layoutEditor} cards={[
          { id: "copies", title: "Scheine", content: (<>
<dl className="ins-kpi"><dt>Scheine</dt><dd className="ins-kpi-num">{fmt(matched.copies)}</dd>{last && <dd><Delta value={current.copies - last.copies}/></dd>}</dl>
          </>) },
          { id: "progress", title: "Fortschritt", content: (<>
<dl className="ins-kpi"><dt>Fortschritt</dt><dd className="ins-kpi-num">{goalPercent === undefined ? '–' : `${fmt(goalPercent)} %`}</dd>
              <dd className="ins-muted">{metrics.total ? `${fmt(metrics.owned)} / ${fmt(metrics.total)} Nennwerte` : 'Kein Sammelziel'}</dd>
              {deltaPct !== undefined && <dd><Delta value={deltaPct} unit="points"/></dd>}</dl>
          </>) },
          { id: "value", title: "Schätzwert", content: (<>
<dl className="ins-kpi"><dt>Schätzwert</dt><dd className="ins-kpi-num">{matched.valued ? <Money cents={matched.cents}/> : '–'}</dd>
              <dd className="ins-muted">{matched.valued ? `${fmt(matched.valued)} von ${fmt(matched.copies)} bewertet` : 'Keine Bewertung'}</dd>
              {deltaMoney !== undefined && <dd><Delta value={deltaMoney} unit="money"/></dd>}</dl>
          </>) },
          { id: "goals", title: "Sammelziele", wide: true, content: (<>
<Goals groups={data.groups} complete={data.complete} targets={data.targets} readOnly={readOnly || offline} seriesLink={seriesLink}
          preview onSeeAll={() => { setAllGoals(true); setGoalsRevision(value => value + 1); goTo('stock', true); }}/>
          </>) },
          { id: "quality-preview", title: "Datenqualität", available: hasNotes, content: (<>
{hasNotes && <section className="ins-surface ins-quality-preview" aria-label="Datenqualität">
          <div className="ins-line"><SectionHead title="Datenqualität" text={issues ? `${fmt(issues)} ${issues === 1 ? 'Hinweis' : 'Hinweise'}` : 'Alles vollständig erfasst.'}/>
            <button className="ins-text ins-screen" type="button" onClick={() => goTo('quality')}>Daten prüfen <span aria-hidden="true">→</span></button></div>
          {issues > 0 && <ul className="ins-quality-preview-list">{qualityKeys.map(key => quality[key].length > 0 && <li key={key}>{issueTitle[key]} <strong>{fmt(quality[key].length)}</strong></li>)}</ul>}
        </section>}
          </>) },
          { id: "more", title: "Weitere Kennzahlen", content: (<>
<details className="ins-surface ins-more ins-further"><summary>Weitere Kennzahlen</summary>
          <dl className="ins-further-grid">
            <div><dt>Serien mit Exemplaren</dt><dd><strong>{fmt(data.seriesWithCopies)}</strong>{last && <> · <Delta value={current.series - last.series}/></>}</dd></div>
            {extras.years && <div><dt>Druckjahre</dt><dd><strong>{extras.years.oldest === extras.years.newest ? extras.years.oldest : `${extras.years.oldest}–${extras.years.newest}`}</strong> · Median: {decimalYear.format(extras.years.median)}</dd></div>}
            {extras.value && <div><dt>Wertdetails</dt><dd>Median: <strong>{formatEur(extras.value.median)}</strong><br/>{extras.value.q1 === undefined || extras.value.q3 === undefined ? 'Quartile ab 4 Werten' : `P25 / P75: ${formatEur(extras.value.q1)} / ${formatEur(extras.value.q3)}`}</dd></div>}
          </dl>
        </details>
          </>) },
        ]}/>
        {canShowChanges && <p className="ins-muted ins-visit-caption">{last ? `Vergleich zum letzten Besuch am ${stamp.format(last.at)} · auf diesem Gerät.` : 'Erster Stand gespeichert · nur auf diesem Gerät.'}</p>}
        </section>
      </div>
      <div {...panelProps('analysis')}>
        <StatisticsLayoutGrid area="analysis" active={tab === 'analysis'} editor={layoutEditor} cards={[
          { id: "chart", title: "Verteilung deiner Sammlung", content: (<>
{tab === 'analysis' && <section className="ins-surface" aria-label="Verteilung deiner Sammlung">
          <SectionHead title="Verteilung deiner Sammlung" text="Wähle einen Balken, um die Exemplare zu filtern. Der Pfeil öffnet passende Ansichten."/>
          <div className="ins-segments ins-screen ins-chart-switch" role="group" aria-label="Diagramm auswählen">{chartOptions.map(([key, label]) =>
            <button key={key} type="button" aria-pressed={key === chart} onClick={() => setChart(key)}>{label}</button>)}</div>
          <section className="ins-chart ins-chart-current" aria-label={chartTitle}><h3>{chartTitle}</h3>
            <Bins key={`${chart}:${scope.country}:${scope.currency}:${scope.series}`} bins={bins} kind={chart} active={facets[chart]} choose={value => pick(chart, value)} open={bin => openBin(chart, bin)}/>
          </section>
        </section>}
          </>) },
          { id: "ranking", title: "Ranglisten", content: (<>
<section className="ins-surface" aria-label="Ranglisten"><SectionHead title="Ranglisten" text="Die fünf stärksten Positionen nach Anzahl oder Schätzwert."/>
          <Ranking rows={data.rows} level={level} drill={drill} open={openRow}/>
        </section>
          </>) },
          { id: "insights", title: "Erkenntnisse", wide: true, content: (<>
{tab === 'analysis' && <CollectionInsights notes={notes} groupIndex={groupIndex} openNote={openNote}/>}
          </>) },
        ]}/>
      </div>
      <div {...panelProps('stock')}>
        <StatisticsLayoutGrid area="stock" active={tab === 'stock'} editor={layoutEditor} cards={[
          { id: "coverage", title: "Katalogabdeckung", available: Boolean(coverage.total), content: (<>
{!!coverage.total && <section className="ins-surface ins-catalog" aria-label="Katalogabdeckung"><div><h2>Katalogabdeckung{catalogArea ? ` · ${catalogArea}` : ''}</h2>
          <p><strong>{fmt(coverage.owned)} / {fmt(coverage.total)}</strong> erfasste Nennwerte im Album</p><p className="ins-muted">Je Ausgabe gezählt{catalogArea ? ' · für das ganze Ausgabegebiet' : ' · für die gesamte Sammlung'}.</p></div>
          <progress max={coverage.total} value={coverage.owned} aria-label="Abdeckung bekannter Katalognennwerte"/>
          {!readOnly && <Link className="ins-button ins-screen" to={catalogArea ? `/katalog?${new URLSearchParams({ land: catalogArea })}` : '/katalog'}>Weltkatalog öffnen <span aria-hidden="true">↗</span></Link>}
        </section>}
          </>) },
          { id: "inventory", title: "Bestandstabelle", wide: true, content: (<>
<RowsTable key={JSON.stringify([scope, facets])} rows={data.rows} level={level} drill={drill} open={openRow} readOnly={readOnly} seriesLink={seriesLink}/>
          </>) },
          { id: "open-goals", title: "Offene Sammelziele", content: (<>
<div ref={goalsTarget} tabIndex={-1} className="ins-goals-target" aria-label="Offene Sammelziele">
          <Goals key={goalsRevision} groups={data.groups} complete={data.complete} targets={data.targets} readOnly={readOnly || offline} seriesLink={seriesLink}
            showAll={allGoals} onToggleAll={() => setAllGoals(value => !value)}/>
        </div>
          </>) },
        ]}/>
      </div>
      <div {...panelProps('quality')}>
        <StatisticsLayoutGrid area="quality" active={tab === 'quality'} editor={layoutEditor} cards={[
          { id: "quality", title: "Datenqualität", wide: true, content: (<>
<section className="ins-surface" aria-label="Datenqualität">
          <SectionHead title="Datenqualität" text={!hasNotes ? 'In dieser Auswahl gibt es keine Scheine zu prüfen.' : issues
            ? `${fmt(affected)} ${affected === 1 ? 'Schein hat' : 'Scheine haben'} fehlende Angaben. Ein Schein kann in mehreren Gruppen auftauchen.`
            : 'Alles vollständig erfasst – super.'}/>
          {issues > 0 && <ul className="ins-quality-rows">{qualityKeys.map(key => quality[key].length > 0 && <li key={key}>
            <button type="button" className="ins-quality-choice" ref={node => { qualityTriggers.current[key] = node; }}
              aria-controls={qualityView === key ? 'ins-quality-results' : undefined} aria-expanded={qualityView === key} onClick={() => {
                if (qualityView === key) document.getElementById('ins-quality-results')?.querySelector<HTMLElement>('.ins-result-head')?.focus();
                else setQualityView(key);
              }}><span>{issueTitle[key]}</span><strong>{fmt(quality[key].length)}</strong><span className="ins-screen" aria-hidden="true">↓</span></button>
          </li>)}</ul>}
        </section>
        {tab === 'quality' && qualityView && <div id="ins-quality-results"><QualityResults key={qualityView} kind={qualityView} notes={quality[qualityView]} groupIndex={groupIndex} openNote={openNote} close={closeQuality}/></div>}
          </>) },
        ]}/>
      </div>
      <p className="ins-footnote">Pro Serie zählt jeder Soll-Nennwert einmal. Zustand, Druckjahr und Schätzwert filtern Exemplare, nicht den Zielstand. Null Euro zählt als Bewertung. Die Katalogabdeckung ist ein Abgleich mit dem integrierten Katalog, keine weltweite Vollständigkeit.</p>
    </>}
    <StatisticsLayoutActions editor={layoutEditor}/>
    {destination && <DestinationMenu target={destination} close={() => setDestination(undefined)} groupIndex={groupIndex} openNote={openNote}/>}
  </div>
    {vitrine && <Vitrine key={vitrine.id} series={vitrine.group.series} notes={vitrine.notes} startId={vitrine.id} close={() => setVitrine(undefined)}/> }
  </>;
}
