import { useAlbumViewer } from '../lib/usePhotos';
import { useEffect, useMemo, useState } from 'react';
import { usePhotos, useThumbnail } from '../lib/usePhotos';
import { Link, useSearchParams } from 'react-router-dom';
import { errorText, startEmpty } from '../lib/db';
import { albumSlots, countryLetter, formatDenomination, sumMetrics } from '../lib/model';
import type { CountryGroup, Note, Series, Side } from '../lib/model';
import { issueArea } from '../lib/atlas';
import { referenceForSeries } from '../lib/catalog';
import { MotifMark } from './Motivwelten';
import { CountryFlag } from './CountryFlag';
import { CountryFactsDialog } from './CountryFacts';
import './AlbumSlots.css';
import { CountryIndex } from './CountryIndex';
import { CollectionPoster } from './CollectionPoster';
import { buildPoster } from '../lib/poster';
import type { PhotoRef } from '../lib/collection-tools';
import { isUnassigned } from '../lib/series-assignment';
import { SeriesReference } from './SeriesReference';
import { Vitrine } from './Vitrine';
import { ErrorMessage, Icon, PhotoImage } from './ui';

function NoteCard({ note, currency, open }: { note: Note; currency: string; open: () => void }) {
  const { ref, visible } = useThumbnail();
  const { photos } = usePhotos(visible ? note.id : undefined);
  return <button ref={ref} type="button" className="note-card owned-card" aria-haspopup="dialog" onClick={open}
    aria-label={`${formatDenomination(note.denomination)} · ${currency}${note.serial ? ` · ${note.serial}` : ''} · vorhanden – in der Vitrine ansehen`}>
    <span className={`note-art${photos?.front && photos?.back ? ' pair' : ''}`}>
      <PhotoImage blob={photos?.front ?? photos?.back} alt={photos?.front ? 'Vorderseite' : 'Rückseite'} lazy />
      {photos?.front && photos.back && <PhotoImage blob={photos.back} alt="Rückseite" lazy />}
    </span>
    <span className="note-body">
      <span className="note-value"><strong>{formatDenomination(note.denomination)}</strong><small>{currency}</small></span>
      <span className="chip is-owned album-owned-check" aria-hidden="true"><Icon name="check" size={15} /></span>
      {(note.year || note.serial || note.frontMotif || note.backMotif) && <span className="note-detail">
        {[note.year, note.serial, note.frontMotif || note.backMotif].filter(Boolean).join(' · ')}
      </span>}
    </span>
  </button>;
}
function MissingCard({ series, value }: { series: Series; value: string }) {
  const viewer = useAlbumViewer();
  const query = new URLSearchParams({ serie: series.id, nennwert: value });
  const label = `${formatDenomination(value)} · ${series.currency}`;
  const content = <><strong>{formatDenomination(value)}</strong><span className="album-missing-label">Fehlt</span></>;
  if (viewer) return <div className="album-missing-slot" aria-label={`${label} fehlt`}>{content}</div>;
  return <Link className="album-missing-slot" to={`/neu?${query}`} aria-label={`${label} fehlt – Schein hinzufügen`}>
    {content}
  </Link>;
}

export function Album({ countries, onboarded, photoRefs }: { countries: CountryGroup[]; onboarded: boolean; photoRefs?: readonly PhotoRef[] }) {
  const viewer = useAlbumViewer();
  const [vitrine, setVitrine] = useState<{ seriesId: string; startId: string; wall?: true; startSide?: Side } | null>(null);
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
  const target = params.get('serie');
  const areaLabel = territory ? countries.map(row => issueArea(row.label)).find(area => area.id === territory)?.label : undefined;
  const activeCountry = country ? countries.find(row => row.key === country)?.label : undefined;
  function updateFilters(values: Record<string, string>, replace = false) {
    const next = new URLSearchParams(params);
    next.delete('serie');
    for (const [key, value] of Object.entries(values)) { if (value) next.set(key, value); else next.delete(key); }
    setParams(next, { replace });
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

  const relevant = countries.filter(row => (!letter || countryLetter(row.label) === letter) && (!country || row.key === country) && (!territory || issueArea(row.label).id === territory));
  const searching = Boolean(search.trim());
  const filtered = relevant.map(row => ({ ...row, currencies: row.currencies.map(currency => ({
    ...currency, series: currency.series.map(group => ({ ...group, lots: albumSlots(group, search).filter(([, entries]) => !ownedOnly || entries.length) }))
      .filter(group => (!searching && !ownedOnly) || group.lots.length),
  })).filter(currency => currency.series.length) })).filter(row => row.currencies.length);
  const wallSeries = vitrine?.wall ? countries.flatMap(row => row.currencies.flatMap(currency => currency.series))
    .find(group => group.series.id === vitrine.seriesId) : undefined;
  const vitrineGroup = vitrine && !vitrine.wall ? filtered.flatMap(row => row.currencies.flatMap(currency => currency.series))
    .find(group => group.series.id === vitrine.seriesId) : undefined;
  const vitrineSeries = wallSeries?.series ?? vitrineGroup?.series;
  const vitrineNotes = wallSeries?.notes ?? vitrineGroup?.lots.flatMap(([, copies]) => copies) ?? [];
  const resultCount = searching ? filtered.reduce((count, row) => count + row.currencies.reduce((sum, currency) =>
    sum + currency.series.reduce((total, group) => total + group.lots.reduce((n, [, copies]) => n + copies.length, 0), 0), 0), 0) : 0;

  const totals = sumMetrics(countries);
  return <>
    <div className="collection-toolbar">
      <div className="collection-heading"><h2>{viewer ? 'Sammlung' : 'Meine Sammlung'}</h2><p>{totals.copies} {totals.copies === 1 ? 'Schein' : 'Scheine'}{totals.total ? ` · ${totals.owned} / ${totals.total} im Sammelziel` : ''}</p></div>
      {!viewer && <div className="collection-actions">
        <Link className="btn secondary compact" to="/sammlung/ansichten">Suchen &amp; verwalten</Link>
        <Link className="btn secondary compact mw-entry" to="/motive"><MotifMark name="symbole" size={17} /> Motive entdecken</Link>
      </div>}
    </div>
    {!countries.length ? <section className="panel empty-state">
      <span className="empty-icon"><Icon name="album" size={30} /></span>
      <h2>{onboarded ? 'Noch keine Banknoten' : 'Dein Album ist noch leer'}</h2>
      <p>{viewer ? 'In dieser Sammlung sind noch keine Banknoten.' : onboarded ? 'Lege einen Schein an oder definiere zuerst die Nominale einer Serie.' : 'Schlag deine Scheine im Weltkatalog nach oder starte mit einem eigenen Eintrag. Der Katalog zählt nicht als Besitz.'}</p>
      {!viewer && <div className="flex flex-wrap justify-center gap-2">
        <Link className="btn secondary" to="/katalog">Im Weltkatalog stöbern</Link>
        {!onboarded && <button className="btn quiet" disabled={busy} data-app-update-block={busy ? true : undefined} onClick={() => void setup(startEmpty)}>Leer starten</button>}
        {onboarded && <Link className="btn quiet" to="/backup">Backup importieren</Link>}
      </div>}
      <ErrorMessage text={error} />
    </section> : <div className="album-layout">
      <div className="album-filters">
        <details className="album-filter-disclosure"><summary>Land wählen <span aria-hidden="true">⌄</span></summary>
          <CountryIndex countries={countries} letter={letter} country={country || territory}
            selectLetter={value => updateFilters({ az: value, land: '', gebiet: '' })}
            selectCountry={value => updateFilters({ land: value === country ? '' : value, gebiet: '' })} />
        </details>
        <div className="album-index-desktop"><CountryIndex countries={countries} letter={letter} country={country || territory}
          selectLetter={value => updateFilters({ az: value, land: '', gebiet: '' })}
          selectCountry={value => updateFilters({ land: value === country ? '' : value, gebiet: '' })} /></div>
      </div>
      <div className="album-content">
        <div className="album-tools panel">
          <label className="search-field">
            <Icon name="search" /> <span className="sr-only">Banknoten durchsuchen</span>
            <input type="search" value={search} onChange={event => updateFilters({ suche: event.target.value }, true)} placeholder="Scheine durchsuchen" />
          </label>
          <div className="album-tool-row">
            <label className="album-toggle"><input type="checkbox" checked={ownedOnly} onChange={event => updateFilters({ ansicht: event.target.checked ? 'vorhanden' : '' })} /> Nur vorhandene Scheine</label>
            {(territory || activeCountry || letter) && <button className="album-filter-chip" type="button" onClick={() => updateFilters({ gebiet: '', land: '', az: '' })} aria-label="Länderfilter entfernen">{areaLabel ?? activeCountry ?? (letter || 'Kartenauswahl')} <span aria-hidden="true">×</span></button>}
          </div>
        </div>
        {searching && <p role="status" className="result-caption">{resultCount} {resultCount === 1 ? 'Schein gefunden' : 'Scheine gefunden'} · Fehlende Slots ausgeblendet</p>}
        {!filtered.length && <section className="panel empty-state"><h2>Keine passenden Scheine</h2><p>Versuche es mit einem anderen Suchbegriff oder setze die Filter zurück.</p>
          <button className="btn secondary" type="button" onClick={() => updateFilters({ az: '', land: '', gebiet: '', suche: '', ansicht: '' })}>Filter zurücksetzen</button></section>}
        {filtered.map(row => <section className="country-section" key={row.key}>
          <h2 className="country-title"><CountryFlag country={row.label} /><button className="country-facts-trigger" type="button" aria-haspopup="dialog" aria-label={`Länderinfo: ${row.label}`} onClick={() => setInfoCountry(row.label)}>{row.label}</button></h2>
          {row.currencies.map(currency => <section className="currency-section" key={currency.key}>
            <h3>{currency.label}</h3>
            {currency.series.map(group => {
              const unassigned = isUnassigned(group.series);
              const reference = unassigned ? undefined : referenceForSeries(group.series);
              const owned = group.lots.flatMap(([, copies]) => copies);
              const missing = group.lots.filter(([, copies]) => !copies.length);
              return <section className="panel series-panel" key={group.series.id} id={`serie-${group.series.id}`}>
                <div className="series-header">
                  <div className="album-series-label">
                    <h4>{group.series.name}</h4>
                    {unassigned ? <span className="muted text-sm">Noch nicht einsortiert</span> : group.metrics.total > 0 &&
                      <span className="album-series-count"><span aria-hidden="true">{group.metrics.owned}/{group.metrics.total}</span>
                        <span className="sr-only">{group.metrics.owned} von {group.metrics.total} Nennwerten vorhanden</span></span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!viewer && !unassigned && <Link className="btn quiet compact" to={`/serie/${group.series.id}`}>Serie bearbeiten</Link>}
                    {!viewer && <Link className="btn secondary compact" to={`/neu?serie=${group.series.id}`}><Icon name="plus" size={17} /> Schein</Link>}
                  </div>
                </div>
                {!unassigned && <SeriesReference reference={reference} baseline={group.series.archive?.baseline} />}
                {group.lots.length ? <div className="album-series-slots"><div className="note-grid">
                  {owned.map(note => <NoteCard key={note.id} note={note} currency={group.series.currency}
                    open={() => setVitrine({ seriesId: group.series.id, startId: note.id })} />)}
                  {missing.length > 0 && <div className="album-missing-grid">{missing.map(([value]) =>
                    <MissingCard key={value} series={group.series} value={value} />)}</div>}
                </div></div>
                  : <p className="series-empty">Noch keine Scheine.{!viewer && ' Unter „Serie bearbeiten“ kannst du ein Sammelziel festlegen.'}</p>}
              </section>;
            })}
          </section>)}
        </section>)}
      </div>
    </div>}
    {infoCountry && <CountryFactsDialog country={infoCountry} close={() => setInfoCountry(undefined)} />}
    <CollectionPoster entries={poster} open={(entry, startSide) => setVitrine({ seriesId: entry.series.id, startId: entry.note.id, startSide, wall: true })} />
    {vitrine && vitrineSeries && vitrineNotes.some(note => note.id === vitrine.startId) && <Vitrine series={vitrineSeries}
      notes={vitrineNotes} startId={vitrine.startId} startSide={vitrine.startSide} close={() => setVitrine(null)} />}
  </>;
}
