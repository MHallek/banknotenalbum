import { useEffect, useId, useMemo, useState } from 'react';
import { useAlbumViewer, usePhotos, useThumbnail } from '../lib/usePhotos';
import { Link, useSearchParams } from 'react-router-dom';
import { errorText, startEmpty } from '../lib/db';
import { formatDenomination, sumMetrics } from '../lib/model';
import type { CountryGroup, Note, Series, Side } from '../lib/model';
import { issueArea } from '../lib/atlas';
import { printYear } from '../lib/chronology';
import { collectionOf, matchesCountries, seriesOrder } from './album-view';
import { MotifMark } from './Motivwelten';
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

const filterKeys = ['az', 'land', 'gebiet', 'suche', 'ansicht', 'luecken', 'sort', 'jahr'] as const;
const reset = Object.fromEntries(filterKeys.map(key => [key, '']));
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
      <span className="chip is-owned album-owned-check" aria-hidden="true"><Icon name="check" size={15} /></span>
      {(note.year || note.frontMotif || note.backMotif) && <span className="note-detail">
        {[note.year, note.frontMotif || note.backMotif].filter(Boolean).join(' · ')}
      </span>}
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
  const ownedOnly = params.get('ansicht') === 'vorhanden';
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
  const areaLabel = territory ? countries.map(row => issueArea(row.label)).find(area => area.id === territory)?.label : undefined;
  const activeCountry = country ? countries.find(row => row.key === country)?.label : undefined;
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

  const searching = Boolean(search.trim());
  const relevant = useMemo(() => matchesCountries(countries, letter, country, territory), [countries, letter, country, territory]);
  const filtered = useMemo(() => {
    const filteredGroups = collectionOf(relevant, search, ownedOnly || year !== undefined, incomplete, order);
    if (year === undefined) return filteredGroups;
    // Keep the real series progress; filtering a year only limits the shown copies.
    return filteredGroups.map(row => ({ ...row, currencies: row.currencies.map(currency => ({ ...currency,
      series: currency.series.map(group => ({ ...group, owned: group.owned.filter(note => note.year === year) })).filter(group => group.owned.length),
    })).filter(currency => currency.series.length) })).filter(row => row.currencies.length);
  }, [relevant, search, ownedOnly, year, incomplete, order]);
  const filters: { label: string; clear: Record<string, string> }[] = [
    ...(territory || country || letter ? [{ label: areaLabel ?? activeCountry ?? (letter || 'Kartenauswahl'), clear: { az: '', land: '', gebiet: '' } }] : []),
    ...(searching ? [{ label: `Suche: ${search.trim()}`, clear: { suche: '' } }] : []),
    ...(ownedOnly ? [{ label: 'Nur vorhandene Scheine', clear: { ansicht: '' } }] : []),
    ...(incomplete ? [{ label: 'Unvollständige Serien', clear: { luecken: '' } }] : []),
    ...(order !== 'standard' ? [{ label: `Sortierung: ${order === 'luecken' ? 'Lücken' : order === 'name' ? 'Name' : 'Fortschritt'}`, clear: { sort: '' } }] : []),
  ];
  const yearActive = year !== undefined;
  const hasFilters = yearActive || filters.length > 0;
  const showCount = searching || yearActive;
  const vitrineGroup = vitrine && !vitrine.tour ? filtered.flatMap(row => row.currencies.flatMap(currency => currency.series))
    .find(group => group.series.id === vitrine.seriesId) : undefined;
  const resultCount = filtered.reduce((count, row) => count + row.currencies.reduce((sum, currency) =>
    sum + currency.series.reduce((total, group) => total + group.owned.length, 0), 0), 0);

  const copies = sumMetrics(countries).copies;
  return <>
    <div className="album-page album-calm">
    <div className="collection-toolbar">
      <div className="collection-heading">
        <h2>{viewer ? 'Sammlung' : 'Meine Sammlung'}</h2>
        <p>{copies} {copies === 1 ? 'Schein' : 'Scheine'}</p>
      </div>
      <div className="collection-actions">
        <Link className="btn secondary compact mw-entry" to={`${viewer?.path ?? ''}/motive`}><MotifMark name="symbole" size={17} /> Motive entdecken</Link>
        <Link className="btn secondary compact" to={`${viewer?.path ?? ''}/zeitmaschine`}>Zeitmaschine</Link>
        <Link className="btn secondary compact" to={`${viewer?.path ?? ''}/statistik`}>Statistik</Link>
        <Link className="btn secondary compact" to={`${viewer?.path ?? ''}/backup`}>Backup</Link>
        {!viewer && <Link className="btn secondary compact album-trash-link" to="/papierkorb" aria-label="Papierkorb" title="Papierkorb">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5" />
          </svg>
        </Link>}
      </div>
    </div>
    {!viewer && device && (device.offline || device.draftCount > 0) && <div className="offline-status album-offline" role="status">
        <span>{device.offline ? 'Offline – vorgemerkte Scheine werden später synchronisiert.' : device.syncIssue ? 'Synchronisierung offen' : 'Wird synchronisiert'}</span>
        <Link to="/profil?bereich=warteschlange">{device.draftCount ? `${device.draftCount} in der ` : ''}Warteschlange</Link>
      </div>}
      {!countries.length ? <section className="panel empty-state">
      <span className="empty-icon"><Icon name="album" size={30} /></span>
      <h2>{onboarded ? 'Noch keine Banknoten' : 'Dein Album ist noch leer'}</h2>
      <p>{viewer ? 'In dieser Sammlung sind noch keine Banknoten.' : onboarded ? 'Lege einen Schein an oder definiere zuerst die Nominale einer Serie.' : 'Schlag deine Scheine im Weltkatalog nach oder starte mit einem eigenen Eintrag. Der Katalog zählt nicht als Besitz.'}</p>
      {!viewer && <div className="flex flex-wrap justify-center gap-2">
        <Link className="btn secondary" to="/katalog">Im Weltkatalog stöbern</Link>
        {!onboarded && !device?.offline && <button className="btn quiet" disabled={busy} data-app-update-block={busy ? true : undefined} onClick={() => void setup(startEmpty)}>Leer starten</button>}
        {onboarded && <Link className="btn quiet" to="/backup">Backup importieren</Link>}
      </div>}
      <ErrorMessage text={error} />
    </section> : <div className="album-layout">
      <div className="album-filters album-filter-sidebar">
        <div className="album-toolbar-filters">
          <div className="album-search-line">
            <label className="search-field">
              <Icon name="search" />
              <input type="search" aria-label="Banknoten durchsuchen" value={search} onChange={event => updateFilters({ suche: event.target.value }, true)} placeholder="Scheine durchsuchen" />
            </label>
            <button className="btn secondary compact album-filter-toggle" type="button" aria-expanded={moreFilters}
              aria-controls={filterOptions} onClick={() => setMoreFilters(value => !value)}>Filter</button>
          </div>
          <div className={`album-filter-options${moreFilters ? ' is-open' : ''}`} id={filterOptions}>
            <button type="button" className="album-toggle" aria-pressed={ownedOnly}
              onClick={() => updateFilters({ ansicht: ownedOnly ? '' : 'vorhanden' })}>Nur vorhandene</button>
            <button type="button" className="album-toggle" aria-pressed={incomplete}
              onClick={() => updateFilters({ luecken: incomplete ? '' : 'ja' })}>Unvollständige Serien</button>
            <label className="album-sort"><span className="sr-only">Serien sortieren</span><select value={order}
              onChange={event => updateFilters({ sort: event.target.value === 'standard' ? '' : event.target.value })}>
              <option value="standard">Sortierung: Standard</option><option value="fortschritt">Fortschritt</option>
              <option value="luecken">Größte Lücken</option><option value="name">Name</option>
            </select></label>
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
          <CountryIndex countries={countries} letter={letter} country={country || (territory && relevant.length === 1 ? relevant[0].key : territory)}
            selectLetter={value => updateFilters({ az: value, land: '', gebiet: '' })}
            selectCountry={value => updateFilters({ land: value === country ? '' : value, gebiet: '' })} />
        </details>
        <div className="album-index-desktop"><CountryIndex countries={countries} letter={letter} country={country || (territory && relevant.length === 1 ? relevant[0].key : territory)}
          selectLetter={value => updateFilters({ az: value, land: '', gebiet: '' })}
          selectCountry={value => updateFilters({ land: value === country ? '' : value, gebiet: '' })} /></div>
      </div>
      <div className="album-content">
        {!filtered.length && <section className="panel empty-state"><h2>Keine passenden Scheine</h2><p>Versuche es mit einem anderen Suchbegriff oder setze die Filter zurück.</p>
          <button className="btn secondary" type="button" onClick={() => updateFilters(reset)}>Filter zurücksetzen</button></section>}
        {!!filtered.length && <div className="album-series-region">
          <div className="album-series-grid">
            {filtered.flatMap(row => row.currencies.flatMap(currency => currency.series.map(group => {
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
                      {unassigned ? <span className="album-series-count">Noch nicht einsortiert</span> : group.metrics.total > 0 &&
                        <span className="album-series-count"><span aria-hidden="true">{group.metrics.owned}/{group.metrics.total}</span>
                          <span className="sr-only">{group.metrics.owned} von {group.metrics.total} Nennwerten vorhanden</span></span>}
                    </div>
                  </div>
                  {!viewer && <div className="album-series-actions">
                    {!unassigned && <Link className="btn quiet compact" to={`/serie/${group.series.id}`}>Serie bearbeiten</Link>}
                    <Link className="btn secondary compact" to={`/neu?serie=${group.series.id}`}><Icon name="plus" size={17} /> Schein</Link>
                  </div>}
                </div>
                {owned.length || missing.length ? <div className="album-series-slots"><div className="note-grid">
                  {owned.map(note => <NoteCard key={note.id} note={note} currency={group.series.currency}
                    open={() => setVitrine({ seriesId: group.series.id, startId: note.id })} />)}
                  {missing.length > 0 && <div className="album-missing-grid">{missing.map(([value]) =>
                    <MissingCard key={value} series={group.series} value={value} />)}</div>}
                </div></div>
                  : <p className="series-empty">Noch keine Scheine.{!viewer && ' Unter „Serie bearbeiten“ kannst du ein Sammelziel festlegen.'}</p>}
              </section>;
            })))}
          </div>
        </div>}
      </div>
    </div>}
    </div>
    {infoCountry && <CountryFactsDialog country={infoCountry} close={() => setInfoCountry(undefined)} />}
    <CollectionPoster entries={poster} open={(entry, startSide, sequence) => setVitrine({ startId: entry.note.id, startSide, tour: sequence })} />
    {vitrine?.tour ? <Vitrine tour={vitrine.tour} startId={vitrine.startId} startSide={vitrine.startSide} close={() => setVitrine(null)} />
      : vitrine && vitrineGroup?.owned.some(note => note.id === vitrine.startId) && <Vitrine series={vitrineGroup.series}
        notes={vitrineGroup.owned} startId={vitrine.startId} close={() => setVitrine(null)} />}
  </>;
}
