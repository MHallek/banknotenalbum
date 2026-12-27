import { useEffect, useState } from 'react';
import { usePhotos, useThumbnail } from '../lib/usePhotos';
import { Link, useSearchParams } from 'react-router-dom';
import { errorText, loadStarterData, startEmpty } from '../lib/db';
import { albumSlots, countryLetter, formatDenomination, sumMetrics } from '../lib/model';
import type { CountryGroup, Note, Series } from '../lib/model';
import { CountryIndex } from './CountryIndex';
import { Vitrine } from './Vitrine';
import { ErrorMessage, Icon, PageTitle, PhotoImage, Progress, Summary } from './ui';

function NoteCard({ note, currency, open }: { note: Note; currency: string; open: () => void }) {
  const { ref, visible } = useThumbnail();
  const { photos } = usePhotos(visible ? note.id : undefined);
  return <button ref={ref} type="button" className="note-card owned-card" aria-haspopup="dialog" onClick={open}
    aria-label={`${formatDenomination(note.denomination)} · ${currency}${note.serial ? ` · ${note.serial}` : ''} in der Vitrine ansehen`}>
    <span className={`note-art${photos?.front && photos?.back ? ' pair' : ''}`}>
      <PhotoImage blob={photos?.front ?? photos?.back} alt={photos?.front ? 'Vorderseite' : 'Rückseite'} lazy />
      {photos?.front && photos.back && <PhotoImage blob={photos.back} alt="Rückseite" lazy />}
    </span>
    <span className="note-body">
      <span className="note-value"><strong>{formatDenomination(note.denomination)}</strong><small>{currency}</small></span>
      <span className="chip is-owned"><Icon name="check" size={13} /> Vorhanden</span>
      {(note.year || note.serial || note.frontMotif || note.backMotif) && <span className="note-detail">
        {[note.year, note.serial, note.frontMotif || note.backMotif].filter(Boolean).join(' · ')}
      </span>}
    </span>
  </button>;
}
function MissingCard({ series, value }: { series: Series; value: string }) {
  const query = new URLSearchParams({ serie: series.id, nennwert: value });
  return <Link className="note-card missing-card" to={`/neu?${query}`} aria-label={`${formatDenomination(value)} · ${series.currency} fehlt – Schein hinzufügen`}>
    <div className="note-art"><span className="ghost-note"><Icon name="plus" size={22} /></span></div>
    <div className="note-body">
      <div className="note-value"><strong>{formatDenomination(value)}</strong><small>{series.currency}</small></div>
      <span className="chip is-missing">Fehlt</span>
    </div>
  </Link>;
}

export function Album({ countries, onboarded }: { countries: CountryGroup[]; onboarded: boolean }) {
  const [letter, setLetter] = useState('');
  const [country, setCountry] = useState('');
  const [search, setSearch] = useState('');
  const [vitrine, setVitrine] = useState<{ seriesId: string; startId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [params, setParams] = useSearchParams();
  const target = params.get('serie');
  const targetExists = countries.some(row => row.currencies.some(currency => currency.series.some(group => group.series.id === target)));
  useEffect(() => {
    if (!target || !targetExists) return;
    setLetter(''); setCountry(''); setSearch('');
  }, [target, targetExists]);
  useEffect(() => {
    if (target && targetExists && !letter && !country && !search) {
      const frame = requestAnimationFrame(() => document.getElementById(`serie-${target}`)?.scrollIntoView({ block: 'start' }));
      return () => cancelAnimationFrame(frame);
    }
  }, [target, targetExists, letter, country, search]);
  function clearTarget() { if (target) setParams({}, { replace: true }); }
  async function setup(action: () => Promise<void>) {
    setBusy(true); setError('');
    try { await action(); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }

  const relevant = countries.filter(row => (!letter || countryLetter(row.label) === letter) && (!country || row.key === country));
  const searching = Boolean(search.trim());
  const filtered = relevant.map(row => ({ ...row, currencies: row.currencies.map(currency => ({
    ...currency, series: currency.series.map(group => ({ ...group, lots: albumSlots(group, search) }))
      .filter(group => !searching || group.lots.length),
  })).filter(currency => currency.series.length) })).filter(row => row.currencies.length);
  const vitrineGroup = vitrine ? filtered.flatMap(row => row.currencies.flatMap(currency => currency.series))
    .find(group => group.series.id === vitrine.seriesId) : undefined;
  const vitrineNotes = vitrineGroup?.lots.flatMap(([, copies]) => copies) ?? [];
  const resultCount = searching ? filtered.reduce((count, row) => count + row.currencies.reduce((sum, currency) =>
    sum + currency.series.reduce((total, group) => total + group.lots.reduce((n, [, copies]) => n + copies.length, 0), 0), 0), 0) : 0;

  return <>
    <PageTitle kicker="DEINE SAMMLUNG" title="Banknotenalbum" description="Sammle deine Scheine nach Land, Währung und Serie. Auf einen Blick siehst du, welche Nominale dir noch fehlen."
      actions={<><Link className="btn primary" to="/neu"><Icon name="plus" /> Schein hinzufügen</Link><Link className="btn secondary" to="/serie/neu">Neue Serie</Link></>} />
    <Summary metrics={sumMetrics(countries)} />
    <Link className="zeit-link" to="/zeitmaschine"><span className="zeit-link-mark" aria-hidden="true">◷</span><span><strong>Zeitmaschine</strong><small>Reise durch die Druckjahre deiner Sammlung und überblende zwei Scheine.</small></span><span aria-hidden="true">↗</span></Link>
    {!countries.length ? <section className="panel empty-state">
      <span className="empty-icon"><Icon name="album" size={30} /></span>
      <h2>{onboarded ? 'Noch keine Banknoten' : 'Dein Album ist noch leer'}</h2>
      <p>{onboarded ? 'Lege einen Schein an oder definiere zuerst die Nominale einer Serie.' : 'Starte leer oder lade Euro- und DM-Serien als Vorlagen. Dabei werden keine Banknoten eingetragen.'}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <button className="btn secondary" disabled={busy} onClick={() => void setup(loadStarterData)}>Beispielserien laden</button>
        {!onboarded && <button className="btn quiet" disabled={busy} onClick={() => void setup(startEmpty)}>Leer starten</button>}
        {onboarded && <Link className="btn quiet" to="/backup">Backup importieren</Link>}
      </div>
      <ErrorMessage text={error} />
    </section> : <div className="album-layout">
      <CountryIndex countries={countries} letter={letter} country={country}
        selectLetter={value => { clearTarget(); setLetter(value); setCountry(''); }}
        selectCountry={value => { clearTarget(); setCountry(value === country ? '' : value); }} />
      <div className="album-content">
        <label className="search-field">
          <Icon name="search" /> <span className="sr-only">Banknoten durchsuchen</span>
          <input type="search" value={search} onChange={event => { clearTarget(); setSearch(event.target.value); }} placeholder="Suche nach Land, Serie, Jahr, Seriennummer oder Motiv" />
        </label>
        {searching && <p role="status" className="result-caption">{resultCount} {resultCount === 1 ? 'Schein gefunden' : 'Scheine gefunden'} · Fehlende Slots ausgeblendet</p>}
        {!filtered.length && <section className="panel empty-state"><h2>Keine passenden Scheine</h2><p>Ändere den Suchbegriff oder setze die Länderfilter zurück.</p>
          <button className="btn secondary" onClick={() => { setLetter(''); setCountry(''); setSearch(''); }}>Filter zurücksetzen</button></section>}
        {filtered.map(row => <section className="country-section" key={row.key}>
          <h2>{row.label}</h2>
          {row.currencies.map(currency => <section className="currency-section" key={currency.key}>
            <h3>{currency.label}</h3>
            {currency.series.map(group => {
              const firstNote = group.lots.find(([, copies]) => copies.length)?.[1][0];
              return <section className="panel series-panel" key={group.series.id} id={`serie-${group.series.id}`}>
                <div className="series-header">
                  <div><h4>{group.series.name}</h4><Progress metrics={group.metrics} title={group.series.name} /></div>
                  <div className="flex flex-wrap items-center gap-2">
                    {firstNote && <button type="button" className="btn quiet compact" aria-haspopup="dialog" onClick={() => setVitrine({ seriesId: group.series.id, startId: firstNote.id })}>
                      <Icon name="image" size={16} /> Vitrine
                    </button>}
                    <Link className="btn quiet compact" to={`/serie/${group.series.id}`}>Serie bearbeiten</Link>
                    <Link className="btn secondary compact" to={`/neu?serie=${group.series.id}`}><Icon name="plus" size={17} /> Schein</Link>
                  </div>
                </div>
                {group.lots.length ? <div className="note-grid">{group.lots.flatMap(([value, copies]) => copies.length
                  ? copies.map(note => <NoteCard key={note.id} note={note} currency={group.series.currency}
                    open={() => setVitrine({ seriesId: group.series.id, startId: note.id })} />)
                  : [<MissingCard key={`missing-${value}`} series={group.series} value={value} />])}</div>
                  : <p className="series-empty">Noch keine Scheine. Unter „Serie bearbeiten“ kannst du die Soll-Nominale festlegen.</p>}
              </section>;
            })}
          </section>)}
        </section>)}
      </div>
    </div>}
    {vitrine && vitrineGroup && vitrineNotes.length > 0 && <Vitrine series={vitrineGroup.series}
      notes={vitrineNotes} startId={vitrine.startId} close={() => setVitrine(null)} />}
  </>;
}
