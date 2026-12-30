import { withAppUpdateBlock } from '../lib/app-update-guard';
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useAlbumViewer, usePhotos, useThumbnail } from '../lib/usePhotos';
import { Link, useSearchParams } from 'react-router-dom';
import { errorText, startEmpty } from '../lib/db';
import { formatDenomination } from '../lib/model';
import type { CountryGroup, Note, Series, Side } from '../lib/model';
import { atlasAreas, issueArea } from '../lib/atlas';
import { printYear } from '../lib/chronology';
import { albumAreaLabel, albumCandidates, albumScope, collectionOf, matchesCountries, prepareNoteSearch, seriesOrder } from './album-view';
import type { CatalogSlot } from './album-view';
import { AlbumMap, atlasSelection, GlobeMark } from './Atlas';
import { EditAlbumSeries } from './AddEntry';
import { ProfileDialog } from './Catalog';
import { catalogKinds, catalogRegions, catalogValue } from '../lib/catalog';
import type { CatalogKind } from '../lib/catalog';
import { banknoteProfile } from '../lib/catalogProfiles';
import { CountryFlag } from './CountryFlag';
import { CountryFactsDialog } from './CountryFacts';
import './AlbumSlots.css';
import './AlbumPage.css';
import { CountryIndex } from './CountryIndex';
import { CollectionPoster } from './CollectionPoster';
import { buildPoster } from '../lib/poster';
import type { PosterEntry } from '../lib/poster';
import type { PhotoRef } from '../lib/collection-tools';
import { isUnassigned } from '../lib/series-assignment';
import { Vitrine } from './Vitrine';
import { ErrorMessage, Icon, PhotoImage } from './ui';

const filterKeys = ['az', 'land', 'gebiet', 'suche', 'ansicht', 'luecken', 'sort', 'jahr', 'region', 'art', 'wert'] as const;
const reset = Object.fromEntries(filterKeys.map(key => [key, '']));
const emptyMatches: ReadonlySet<string> = new Set();
const seriesBatch = 30;
type AlbumOffline = { offline: boolean; draftCount: number; syncIssue: boolean };

export function AlbumStatus({ error, offline = false, retry }: { error: boolean; offline?: boolean; retry: () => void }) {
  return <div className="album-page album-state" aria-busy={!error}>
    {error ? <section className="panel empty-state" role="alert">
      <h3>Sammlung konnte nicht geladen werden</h3>
      <p>{offline ? 'Es ist keine Offline-Kopie verfügbar. Öffne die Sammlung wieder mit Internet.' : 'Bitte versuche es erneut.'}</p>
      <button className="album-control" type="button" onClick={retry}>Erneut versuchen</button>
    </section> : <>
      <p className="sr-only" role="status">Sammlung wird geladen …</p>
      <div className="album-layout" aria-hidden="true">
        <div className="album-skeleton-index album-skeleton" />
        <div className="album-skeleton-content">
          <div className="album-skeleton album-skeleton-tools" />
          {[0, 1].map(key => <div className="album-skeleton-series" key={key}>
            <div className="album-skeleton album-skeleton-title" />
            <div className="album-skeleton-cards">{[0, 1, 2, 3].map(index => <div className="album-skeleton" key={index} />)}</div>
          </div>)}
        </div>
      </div>
    </>}
  </div>;
}

function NoteCard({ note, currency, open }: { note: Note; currency: string; open: () => void }) {
  const { ref, visible } = useThumbnail();
  const { photos } = usePhotos(visible ? note.id : undefined);
  return <button ref={ref} type="button" className="note-card owned-card" aria-haspopup="dialog" onClick={open}
    aria-label={`${formatDenomination(note.denomination)} · ${currency} · vorhanden – in der Vitrine ansehen`}>
    <span className={`note-art${photos?.front && photos?.back ? ' pair' : ''}`}>
      <PhotoImage blob={photos?.front ?? photos?.back} alt={photos?.front ? 'Vorderseite' : 'Rückseite'} lazy />
      {photos?.front && photos.back && <PhotoImage blob={photos.back} alt="Rückseite" lazy />}
    </span>
    <span className="note-body">
      <span className="note-value"><strong>{formatDenomination(note.denomination)}</strong></span>
      {(note.year || note.frontMotif || note.backMotif) && <span className="note-detail">
        {[note.year, note.frontMotif || note.backMotif].filter(Boolean).join(' · ')}
      </span>}
    </span>
  </button>;
}
function CatalogNoteCard({ slot, open }: { slot: CatalogSlot; open: () => void }) {
  const { entry, value } = slot;
  const profile = banknoteProfile(entry.id, value);
  return <button type="button" className="note-card owned-card album-catalog-card" aria-haspopup="dialog"
    aria-label={`${formatDenomination(value)} ${entry.currency} · nicht im Album – Steckbrief ansehen`} onClick={open}>
    <span className="note-art album-catalog-art"><Icon name="banknote" size={26} /></span>
    <span className="note-body">
      <span className="note-value"><strong>{formatDenomination(value)}</strong></span>
      <span className="note-detail">{profile?.front || profile?.back || 'Nicht im Album'}</span>
    </span>
  </button>;
}

function MissingCard({ series, value }: { series: Series; value: string }) {
  const viewer = useAlbumViewer();
  const query = new URLSearchParams({ serie: series.id, nennwert: value });
  const label = `${formatDenomination(value)} · ${series.currency}`;
  const content = <strong>{formatDenomination(value)}</strong>;
  if (viewer) return <div className="album-missing-slot">{content}<span className="sr-only"> – fehlt</span></div>;
  return <Link className="album-missing-slot" to={`/neu?${query}`} aria-label={`${label} fehlt – Schein hinzufügen`}>
    {content}
  </Link>;
}

export function Album({ countries, onboarded, photoRefs, device }: { countries: CountryGroup[]; onboarded: boolean; photoRefs?: readonly PhotoRef[]; device?: AlbumOffline }) {
  const viewer = useAlbumViewer();
  const [vitrine, setVitrine] = useState<
    { startId: string; seriesId: string; tour?: never; startSide?: never } |
    { startId: string; seriesId?: never; tour: readonly PosterEntry[]; startSide?: Side } | null
  >(null);
  const poster = useMemo(() => photoRefs ? buildPoster(countries, photoRefs) : [], [countries, photoRefs]);
  const [infoCountry, setInfoCountry] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [params, setParams] = useSearchParams();
  const letter = params.get('az') ?? '';
  const country = params.get('land') ?? '';
  const territory = params.get('gebiet') ?? '';
  const search = params.get('suche') ?? '';
  const showAll = params.get('ansicht') === 'alle';
  const region = params.get('region') ?? '';
  const kind = params.get('art') ?? '';
  const value = params.get('wert') ?? '';
  const invalidValue = Boolean(value.trim() && !catalogValue(value));
  const [profile, setProfile] = useState<CatalogSlot>();
  const [limit, setLimit] = useState({ key: '', count: seriesBatch });
  const resultsRef = useRef<HTMLDivElement>(null);
  const mapTools = useId();
  const [mapOpen, setMapOpen] = useState(false);
  const incomplete = params.get('luecken') === 'ja';
  const order = seriesOrder(params.get('sort'));
  const year = printYear(Number(params.get('jahr')));
  const yearInput = useId();
  // Only offer years from the album; all other filters can still be combined with them.
  const years = useMemo(() => [...new Set(countries.flatMap(row => row.currencies.flatMap(currency =>
    currency.series.flatMap(group => group.notes.flatMap(note => {
      const value = printYear(note.year);
      return value === undefined ? [] : [value];
    })),
  )))].sort((a, b) => a - b), [countries]);
  const yearIndex = year === undefined ? years.length - 1 : years.indexOf(year);
  const target = params.get('serie');
  const [moreFilters, setMoreFilters] = useState(false);
  const filterOptions = useId();
  const scope = useMemo(() => albumScope(countries, showAll), [countries, showAll]);
  const indexCountries = useMemo(() => showAll ? scope.countries : countries.filter(row => row.metrics.copies > 0), [scope, showAll, countries]);
  const mapAreas = useMemo(() => atlasAreas(countries), [countries]);
  const activeCountry = country ? indexCountries.find(row => row.key === country)?.label : undefined;
  const selectedId = territory || (activeCountry ? issueArea(activeCountry).id : '');
  const selectedArea = useMemo(() => mapAreas.find(area => area.id === selectedId) ?? atlasSelection(selectedId), [mapAreas, selectedId]);
  const areaLabel = territory ? selectedArea?.label ?? albumAreaLabel(scope.countries, territory) : undefined;
  function updateFilters(values: Record<string, string>, replace = false) {
    const next = new URLSearchParams(params);
    next.delete('serie');
    for (const [key, value] of Object.entries(values)) { if (value) next.set(key, value); else next.delete(key); }
    if (next.toString() !== params.toString()) setParams(next, { replace, preventScrollReset: true });
  }
  useEffect(() => {
    if (!target) return;
    const frame = requestAnimationFrame(() => document.getElementById(`serie-${target}`)?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(frame);
  }, [target, countries]);
  async function setup(action: () => Promise<void>) {
    setBusy(true); setError('');
    try { await action(); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }

  const deferredSearch = useDeferredValue(search);
  const searching = Boolean(search.trim());
  const searchingResults = Boolean(deferredSearch.trim());
  const relevant = useMemo(() => matchesCountries(scope.countries, letter, country, territory), [scope, letter, country, territory]);
  const candidates = useMemo(() => albumCandidates(scope.countries, scope.catalogSlots, { region, kind, value, incomplete, year }),
    [scope, region, kind, value, incomplete, year]);
  const findInAlbum = useMemo(() => prepareNoteSearch(candidates), [candidates]);
  const results = useMemo(() => {
    const motifs = new Set<string>();
    const hits = findInAlbum(deferredSearch, motifs);
    const areas = new Set<string>();
    if (motifs.size > 1) for (const { note, series, entry } of candidates) {
      if (!motifs.has(note.id)) continue;
      const area = issueArea(scope.catalogSlots.has(note.id) ? entry?.country ?? series.country : series.country);
      if (area.code && atlasSelection(area.id)) areas.add(area.id);
    }
    return { hits, matches: areas.size > 1 ? areas : emptyMatches };
  }, [candidates, deferredSearch, findInAlbum, scope]);
  const includeEmpty = showAll && !searchingResults && !region && !kind && !value.trim() && year === undefined;
  const filtered = useMemo(() => collectionOf(relevant, deferredSearch, !includeEmpty, incomplete, order, results.hits, includeEmpty),
    [relevant, deferredSearch, incomplete, includeEmpty, order, results]);
  const seriesRows = useMemo(() => filtered.flatMap(row => row.currencies.flatMap(currency => currency.series.map(group => ({ row, currency, group })))), [filtered]);
  const limitKey = params.toString();
  const visibleCount = limit.key === limitKey ? limit.count : seriesBatch;
  const shownSeries = showAll ? seriesRows.slice(0, visibleCount) : seriesRows;
  const filters: { label: string; clear: Record<string, string> }[] = [
    ...(territory || country || letter ? [{ label: areaLabel ?? activeCountry ?? (letter || 'Kartenauswahl'), clear: { az: '', land: '', gebiet: '' } }] : []),
    ...(searching ? [{ label: `Suche: ${search.trim()}`, clear: { suche: '' } }] : []),
    ...(region ? [{ label: region, clear: { region: '' } }] : []),
    ...(kind ? [{ label: catalogKinds[kind as CatalogKind] ?? kind, clear: { art: '' } }] : []),
    ...(value ? [{ label: `Nennwert: ${value}`, clear: { wert: '' } }] : []),
    ...(incomplete ? [{ label: 'Unvollständige Serien', clear: { luecken: '' } }] : []),
    ...(order !== 'standard' ? [{ label: `Sortierung: ${order === 'luecken' ? 'Lücken' : order === 'name' ? 'Name' : 'Fortschritt'}`, clear: { sort: '' } }] : []),
  ];
  const yearActive = year !== undefined;
  const hasFilters = showAll || yearActive || filters.length > 0;
  const showCount = searching || yearActive || Boolean(region || kind || value);
  const vitrineGroup = vitrine && !vitrine.tour ? seriesRows.find(({ group }) => group.series.id === vitrine.seriesId)?.group : undefined;
  const vitrineNotes = vitrineGroup?.owned.filter(note => !scope.catalogSlots.has(note.id));
  const resultCount = filtered.reduce((count, row) => count + row.currencies.reduce((sum, currency) =>
    sum + currency.series.reduce((total, group) => total + group.owned.length, 0), 0), 0);

  return <>
    <div className="album-page album-calm">
    {!viewer && device && (device.offline || device.draftCount > 0) && <div className="offline-status album-offline" role="status">
        <span>{device.offline ? 'Offline – vorgemerkte Scheine werden später synchronisiert.' : device.syncIssue ? 'Synchronisierung offen' : 'Wird synchronisiert'}</span>
        <Link to="/profil?bereich=warteschlange">{device.draftCount ? `${device.draftCount} in der ` : ''}Warteschlange</Link>
      </div>}
    <div className="album-layout">
      <button className="btn secondary album-map-toggle" type="button" aria-controls={mapTools} aria-expanded={mapOpen}
        onClick={() => setMapOpen(value => !value)}>
        <GlobeMark size={19} /><span>Weltkarte &amp; Filter</span>
        {hasFilters && !mapOpen && <small>Aktiv</small>}
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      <div className={`album-map-tools${mapOpen ? ' is-open' : ''}`} id={mapTools}>
      <AlbumMap areas={mapAreas} selected={selectedArea} matches={searching ? results.matches : emptyMatches}
        pick={area => updateFilters({ az: '', land: '', gebiet: area.id === selectedId ? '' : area.id })} />
      <div className="album-filters album-filter-sidebar">
        <div className="album-toolbar-filters">
          <form className="album-search-line" role="search" onSubmit={event => {
            event.preventDefault();
            resultsRef.current?.focus({ preventScroll: true });
            resultsRef.current?.scrollIntoView({ block: 'start' });
          }}>
            <label className="search-field">
              <input type="search" aria-label="Banknoten durchsuchen" value={search} onChange={event => updateFilters({ suche: event.target.value }, true)} placeholder="Scheine durchsuchen" />
            </label>
            <button className="btn secondary compact album-search-submit" type="submit" aria-label="Suchen" title="Suchen"><Icon name="search" size={18} /></button>
          </form>
          <div className="album-filter-controls">
            <button type="button" className="album-toggle album-scope-toggle" aria-pressed={showAll}
              onClick={() => updateFilters({ ansicht: showAll ? '' : 'alle' })}>Alle anzeigen</button>
            <button className="btn secondary compact album-filter-toggle" type="button" aria-expanded={moreFilters}
              aria-controls={filterOptions} onClick={() => setMoreFilters(value => !value)}>Filter</button>
          </div>
          <div className={`album-filter-options${moreFilters ? ' is-open' : ''}`} id={filterOptions}>
            <button type="button" className="album-toggle" aria-pressed={incomplete}
              onClick={() => updateFilters({ luecken: incomplete ? '' : 'ja' })}>Unvollständige Serien</button>
            <label className="album-sort"><span className="sr-only">Serien sortieren</span><select value={order}
              onChange={event => updateFilters({ sort: event.target.value === 'standard' ? '' : event.target.value })}>
              <option value="standard">Sortierung: Standard</option><option value="fortschritt">Fortschritt</option>
              <option value="luecken">Größte Lücken</option><option value="name">Name</option>
            </select></label>
            <details className="album-extra-filters" open={region || kind || value ? true : undefined}>
              <summary>Weitere Filter</summary>
              <label className="album-sort"><span className="sr-only">Region</span><select value={region}
                onChange={event => updateFilters({ region: event.target.value })}>
                <option value="">Alle Regionen</option>{catalogRegions.map(item => <option key={item}>{item}</option>)}
              </select></label>
              <label className="album-sort"><span className="sr-only">Ausgabeart</span><select value={kind}
                onChange={event => updateFilters({ art: event.target.value })}>
                <option value="">Alle Ausgabearten</option>{Object.entries(catalogKinds).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
              </select></label>
              <label className="search-field"><span className="sr-only">Nennwert</span><input type="text" inputMode="decimal" value={value}
                aria-invalid={invalidValue} placeholder="Nennwert" onChange={event => updateFilters({ wert: event.target.value }, true)} /></label>
            </details>
            {years.length > 0 && <div className="album-year-bar">
              <div className="album-year-copy">
                {years.length > 1 ? <label htmlFor={yearInput}>Druckjahr</label> : <span>Druckjahr</span>}
                {(years.length > 1 || (yearActive && year !== years[0])) &&
                  <strong className={yearActive ? undefined : 'album-filter-reserved'} aria-hidden="true">{year ?? '0000'}</strong>}
              </div>
              {years.length > 1 ? <div className="album-year-scale">
                <input id={yearInput} type="range" min={-1} max={years.length - 1} step={1} value={year === undefined ? -1 : Math.max(0, yearIndex)}
                  aria-valuetext={year === undefined ? 'Alle Jahre' : String(year)}
                  onChange={event => {
                    const selectedYear = years[Number(event.currentTarget.value)];
                    updateFilters({ jahr: selectedYear === undefined ? '' : String(selectedYear) }, true);
                  }} />
                <div aria-hidden="true"><span>{years[0]}</span><span>{years[years.length - 1]}</span></div>
              </div> : <button type="button" className="btn quiet compact album-year-only"
                aria-pressed={year === years[0]} onClick={() => updateFilters({ jahr: String(years[0]) })}>{years[0]}</button>}
              <button type="button" className="btn quiet compact album-all-years" aria-pressed={year === undefined}
                onClick={() => updateFilters({ jahr: '' })}>Alle Jahre</button>
            </div>}
          </div>
          {filters.length > 0 && <div className="album-tool-row" aria-label="Aktive Filter">
            {filters.map(filter => <button key={Object.keys(filter.clear)[0]} className="album-filter-chip" type="button" onClick={() => updateFilters(filter.clear)}
              aria-label={`Filter ${filter.label} entfernen`}>{filter.label} <span aria-hidden="true">×</span></button>)}
          </div>}
          {(years.length > 0 || hasFilters) && <div className="album-year-feedback">
            <div className="album-year-actions">
              {(years.length > 0 || yearActive) && <button className={`album-filter-chip${yearActive ? '' : ' album-filter-reserved'}`}
                type="button" disabled={!yearActive} aria-hidden={!yearActive} onClick={() => updateFilters({ jahr: '' })}
                aria-label={yearActive ? `Filter Druckjahr ${year} entfernen` : undefined}>
                Druckjahr <span aria-hidden="true">×</span>
              </button>}
              <button className={`btn quiet compact${hasFilters ? '' : ' album-filter-reserved'}`} type="button" disabled={!hasFilters}
                aria-hidden={!hasFilters} onClick={() => updateFilters(reset)}>Zurücksetzen</button>
            </div>
            <span className="album-match-status" role="status">
              {showCount ? `${resultCount} ${resultCount === 1 ? 'Schein gefunden' : 'Scheine gefunden'}` : ''}
            </span>
          </div>}
        </div>
        <details className="album-filter-disclosure"><summary>Land wählen <span aria-hidden="true">⌄</span></summary>
          <CountryIndex countries={indexCountries} letter={letter} country={country} territory={territory}
            selectLetter={value => updateFilters({ az: value, land: '', gebiet: '' })}
            selectCountry={value => updateFilters({ land: value, gebiet: '' })} />
        </details>
        <div className="album-index-desktop"><CountryIndex countries={indexCountries} letter={letter} country={country} territory={territory}
          selectLetter={value => updateFilters({ az: value, land: '', gebiet: '' })}
          selectCountry={value => updateFilters({ land: value, gebiet: '' })} /></div>
      </div>
      </div>
      <div className="album-content" ref={resultsRef} tabIndex={-1} role="region" aria-label="Banknoten im Album">
        {!mapAreas.length && !hasFilters ? <section className="panel empty-state">
          <span className="empty-icon"><Icon name="album" size={30} /></span>
          <h2>{onboarded ? 'Noch keine Banknoten' : 'Dein Album ist noch leer'}</h2>
          <p>{viewer ? 'In dieser Sammlung sind noch keine Banknoten.' : onboarded ? 'Lege einen Schein an oder definiere zuerst die Nominale einer Serie.' : 'Lege einen eigenen Schein an oder stöbere in den verfügbaren Ausgaben.'}</p>
          {!viewer && <div className="flex flex-wrap justify-center gap-2">
            <Link className="btn secondary" to="/neu">Neuer Schein</Link>
            {!onboarded && !device?.offline && <button className="btn quiet" disabled={busy} data-app-update-block={busy ? true : undefined} onClick={() => void setup(() => withAppUpdateBlock(startEmpty))}>Leer starten</button>}
          </div>}
          <ErrorMessage text={error} />
        </section> : !filtered.length && <section className="panel empty-state"><h2>Keine passenden Scheine</h2><p>{invalidValue ? 'Gib als Nennwert eine positive Zahl ein, z. B. 20 oder 0,5.' : 'Versuche es mit einem anderen Suchbegriff oder setze die Filter zurück.'}</p>
          <button className="btn secondary" type="button" onClick={() => updateFilters(reset)}>Filter zurücksetzen</button></section>}
        {!!filtered.length && <div className="album-series-region">
          <div className="album-series-grid">
            {shownSeries.map(({ row, currency, group }) => {
              const catalogOnly = group.series.id.startsWith('catalog:');
              const unassigned = isUnassigned(group.series);
              const { owned, missing } = group;
              return <section className="panel series-panel album-series-tile" key={group.series.id} id={`serie-${group.series.id}`}>
                <div className="album-series-head">
                  <div className="album-series-copy">
                    <div className="album-series-origin">
                      <button className="country-facts-trigger album-series-country" type="button" aria-haspopup="dialog"
                        aria-label={`Länderinfo: ${row.label}`} onClick={() => setInfoCountry(row.label)}>
                        <CountryFlag country={row.label} /><span>{row.label}</span>
                      </button>
                      <span className="album-series-dash" aria-hidden="true">–</span>
                      <span className="album-series-currency">{currency.label}</span>
                    </div>
                    <div className="album-series-line">
                      <h3>{group.series.name}</h3>
                      {catalogOnly ? <span className="album-series-count">Nicht im Album</span> : unassigned ? <span className="album-series-count">Noch nicht einsortiert</span> : group.metrics.total > 0 &&
                        <span className="album-series-count"><span aria-hidden="true">{group.metrics.owned}/{group.metrics.total}</span>
                          <span className="sr-only">{group.metrics.owned} von {group.metrics.total} Nennwerten vorhanden</span></span>}
                    </div>
                  </div>
                  {!viewer && !catalogOnly && <div className="album-series-actions">
                    <EditAlbumSeries series={group.series} isUnassigned={unassigned} />
                  </div>}
                </div>
                {owned.length || missing.length ? <div className="album-series-slots"><div className="note-grid">
                  {owned.map(note => {
                    const slot = scope.catalogSlots.get(note.id);
                    return slot ? <CatalogNoteCard key={note.id} slot={slot} open={() => setProfile(slot)} />
                      : <NoteCard key={note.id} note={note} currency={group.series.currency}
                        open={() => setVitrine({ seriesId: group.series.id, startId: note.id })} />;
                  })}
                  {missing.length > 0 && <div className="album-missing-grid">{missing.map(([value]) =>
                    <MissingCard key={value} series={group.series} value={value} />)}</div>}
                </div></div>
                  : <p className="series-empty">Noch keine Scheine.{!viewer && ' Unter „Serie bearbeiten“ kannst du ein Sammelziel festlegen.'}</p>}
              </section>;
            })}
          </div>
          {shownSeries.length < seriesRows.length && <button type="button" className="btn secondary album-show-more"
            onClick={() => setLimit({ key: limitKey, count: visibleCount + seriesBatch })}>Mehr anzeigen</button>}
        </div>}
      </div>
    </div>
    </div>
    {profile && <ProfileDialog {...profile} copies={0} close={() => setProfile(undefined)} />}
    {infoCountry && <CountryFactsDialog country={infoCountry} close={() => setInfoCountry(undefined)} />}
    <CollectionPoster entries={poster} open={(entry, startSide, sequence) => setVitrine({ startId: entry.note.id, startSide, tour: sequence })} />
    {vitrine?.tour ? <Vitrine tour={vitrine.tour} startId={vitrine.startId} startSide={vitrine.startSide} close={() => setVitrine(null)} />
      : vitrine && vitrineGroup && vitrineNotes?.some(note => note.id === vitrine.startId) && <Vitrine series={vitrineGroup.series}
        notes={vitrineNotes} startId={vitrine.startId} close={() => setVitrine(null)} />}
  </>;
}
