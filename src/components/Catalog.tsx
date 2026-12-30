import { withAppUpdateBlock } from '../lib/app-update-guard';
import { searchWorldCatalog } from '../lib/catalog-search';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { addCatalogTarget, errorText } from '../lib/db';
import { useAlbumViewer } from '../lib/usePhotos';
import { de, formatDenomination } from '../lib/model';
import type { Note, Series } from '../lib/model';
import {
  catalog, catalogCollectionIndex, catalogKinds, catalogNotePath, catalogRegions,
  catalogValue, matchingCatalogSeries, referenceFromCatalog,
} from '../lib/catalog';
import type { CatalogEntry } from '../lib/catalog';
import { albumPath, ErrorMessage, Field, Icon } from './ui';
import { banknoteProfile } from '../lib/catalogProfiles';
import { CountryFlag } from './CountryFlag';
import { CountryFactsDialog } from './CountryFacts';
import './Catalog.css';

const PAGE_SIZE = 15;
const integer = new Intl.NumberFormat('de-DE');
const kindEntries = Object.entries(catalogKinds);
type Filter = 'q' | 'region' | 'land' | 'art' | 'wert';

function ProfileDialog({ entry, value, existing, copies, close }: { entry: CatalogEntry; value: string; existing?: Series; copies: number; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const dismiss = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const viewer = useAlbumViewer();
  const data = banknoteProfile(entry.id, value);
  const name = `${formatDenomination(value)} ${entry.code || entry.currency}`;
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    dismiss.current?.focus();
    return () => { if (node.open) node.close(); };
  }, []);
  function closeDialog() {
    dialog.current?.close();
    close();
  }
  return <dialog className="bank-profile" ref={dialog} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); closeDialog(); }}
    onClick={event => { if (event.target === event.currentTarget) closeDialog(); }}>
    <div className="bank-profile-content">
      <header className="bank-profile-header">
        <div><p className="eyebrow country-inline"><CountryFlag country={entry.country} />{entry.country}</p><h2 id={titleId}>{name}</h2></div>
        <button ref={dismiss} type="button" className="btn secondary compact" onClick={closeDialog}>Schließen</button>
      </header>
      <div className="bank-profile-main" role="region" aria-label="Angaben und Quellen" tabIndex={0}>
        <p className="bank-profile-series">{entry.name}</p>
        {existing && <p className="profile-collection-status">
          {copies > 0 ? `${copies} im Album` : existing.expected.includes(value) ? 'Fehlt im Sammelziel' : existing.expected.length ? 'Nicht im Sammelziel' : 'Kein Sammelziel'}
          {copies > 0 && !existing.expected.includes(value) && existing.expected.length > 0 && ' · außerhalb des Sammelziels'}
        </p>}
        {data ? <>
          {(data.issued || data.color || data.material) && <dl className="bank-profile-quick">
            {data.issued && <div><dt>Ausgabe</dt><dd>{data.issued}</dd></div>}
            {data.color && <div><dt>Hauptfarbe</dt><dd>{data.color}</dd></div>}
            {data.material && <div><dt>Material</dt><dd>{data.material}</dd></div>}
          </dl>}
          {(data.front || data.back) && <dl className="bank-profile-facts">
            {data.front && <div><dt>Vorderseite</dt><dd>{data.front}</dd></div>}
            {data.back && <div><dt>Rückseite</dt><dd>{data.back}</dd></div>}
          </dl>}
          {data.detail?.split('\n\n').map((paragraph, i) => <p key={i} className="bank-profile-detail">{paragraph}</p>)}
          <div className="bank-profile-reference"><span>{data.references.length === 1 ? 'Quelle' : 'Quellen'}</span>
            <ul>{data.references.map(reference => <li key={reference.url}><a href={reference.url} target="_blank" rel="noopener noreferrer">{reference.name} ↗</a></li>)}</ul>
          </div>
        </> : <>
          <p className="bank-profile-reference"><a href={entry.source} target="_blank" rel="noopener noreferrer">Quelle zum Katalogeintrag ↗</a></p>
        </>}
      </div>
      {!viewer && <footer className="bank-profile-actions"><Link className="btn primary" to={catalogNotePath(entry, value)} onClick={closeDialog}>Schein ins Album eintragen</Link></footer>}
    </div>
  </dialog>;
}

function CatalogCard({ entry, existing, copies, openCountry }: { entry: CatalogEntry; existing?: Series; copies?: ReadonlyMap<string, number>; openCountry: (country: string) => void }) {
  const viewer = useAlbumViewer();
  const [selectedValue, setSelectedValue] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const owned = entry.expected.filter(value => copies?.has(value)).length;
  async function add() {
    if (viewer || saving || existing || notice) return;
    setSaving(true); setError('');
    try {
      await withAppUpdateBlock(() => addCatalogTarget(entry, entry.expected, referenceFromCatalog(entry)));
      setNotice('Sammelziel gespeichert. Es wurden keine Scheine eingetragen.');
    } catch (err) { setError(errorText(err)); }
    finally { setSaving(false); }
  }
  return <article className="panel catalog-card">
    <div className="catalog-card-meta"><button className="country-inline country-facts-trigger" type="button" aria-haspopup="dialog" aria-label={`Länderinfo: ${entry.country}`} onClick={() => openCountry(entry.country)}><CountryFlag country={entry.country} />{entry.country}</button>{entry.code && <span className="catalog-code">{entry.code}</span>}</div>
    <h2>{entry.name}</h2>
    <p className="catalog-card-sub">{entry.currency} · {catalogKinds[entry.kind]}</p>
    <ul className="catalog-values" aria-label={`Nennwerte: ${entry.name}`}>
      {entry.expected.map(value => {
        const ownedValue = copies?.has(value);
        return <li key={value}><button type="button" aria-haspopup="dialog" onClick={() => setSelectedValue(value)}
          className={`catalog-value${ownedValue ? ' is-owned' : ''}`}
          aria-label={`${formatDenomination(value)} ${entry.code || entry.currency}${ownedValue ? ' · im Album' : ''}`}>
          {ownedValue && <span aria-hidden="true">✓</span>}{formatDenomination(value)}
        </button></li>;
      })}
    </ul>
    <div className="catalog-card-actions">
      {existing ? <><Link className="btn secondary compact" to={`${viewer?.path ?? ''}${albumPath(existing.id)}`}>Im Album öffnen</Link>
        <p className="muted text-sm">{owned} / {entry.expected.length} Katalogwerte eingetragen</p></>
        : !viewer && <button className="btn secondary compact" type="button" disabled={saving || Boolean(notice)} onClick={() => void add()}>
          <Icon name="plus" size={16} /> {saving ? 'Wird gespeichert …' : 'Als Sammelziel übernehmen'}
        </button>}
      {!viewer && existing && !existing.expected.length && <Link className="btn quiet compact"
        to={`/serie/${existing.id}?${new URLSearchParams({ katalog: entry.id })}`}>Soll-Nennwerte vorschlagen</Link>}
      <a className="catalog-source text-sm" href={entry.source} target="_blank" rel="noopener noreferrer"
        aria-label={`Quelle zu ${entry.name} (öffnet in neuem Tab)`}>Quelle ↗</a>
    </div>
    {notice && <p role="status" className="catalog-saved text-sm">{notice}</p>}
    <ErrorMessage text={error} />
    {selectedValue !== null && <ProfileDialog entry={entry} value={selectedValue} existing={existing} copies={copies?.get(selectedValue) ?? 0} close={() => setSelectedValue(null)} />}
  </article>;
}

export function Catalog({ series, notes }: { series: Series[]; notes: Note[] }) {
  const [infoCountry, setInfoCountry] = useState<string>();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const region = params.get('region') ?? '';
  const country = params.get('land') ?? '';
  const kind = params.get('art') ?? '';
  const value = params.get('wert') ?? '';
  const heading = useRef<HTMLHeadingElement>(null);
  const countries = useMemo(() => [...new Set(catalog.filter(row => !region || row.region === region).map(row => row.country))].sort(de.compare), [region]);
  const visible = useMemo(() => searchWorldCatalog({ query, country, region, kind, value }), [query, country, region, kind, value]);
  const index = useMemo(() => catalogCollectionIndex(series), [series]);
  const own = useMemo(() => {
    const out = new Map<string, Map<string, number>>();
    for (const note of notes) {
      const values = out.get(note.seriesId) ?? new Map<string, number>();
      values.set(note.denomination, (values.get(note.denomination) ?? 0) + 1); out.set(note.seriesId, values);
    }
    return out;
  }, [notes]);
  const lastPage = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const requested = Number(params.get('seite') ?? 1);
  const page = Number.isSafeInteger(requested) ? Math.max(1, Math.min(lastPage, requested)) : 1;
  const validAmount = !value.trim() || Boolean(catalogValue(value));
  function filter(key: Filter, nextValue: string) {
    const next = new URLSearchParams(params);
    next.delete('steckbrief');
    if (nextValue) next.set(key, nextValue); else next.delete(key);
    if (key === 'region') next.delete('land');
    next.delete('seite');
    setParams(next, { replace: true });
  }
  function paginate(nextPage: number) {
    const next = new URLSearchParams(params);
    next.delete('steckbrief');
    if (nextPage > 1) next.set('seite', String(nextPage)); else next.delete('seite');
    setParams(next, { replace: true });
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
  }
  return <>
    <section className="panel catalog-filters" aria-label="Weltkatalog filtern">
      <div className="fields-grid">
        <Field label="Land, Währung, Serie oder Motiv suchen"><input type="search" value={query} maxLength={100}
          onChange={event => filter('q', event.target.value)} placeholder="z. B. Japan, BBK3 oder Hokusai" /></Field>
        <Field label="Nennwert"><input inputMode="decimal" value={value} maxLength={30}
          onChange={event => filter('wert', event.target.value)} aria-invalid={!validAmount} placeholder="z. B. 20 oder 0,5" /></Field>
        <Field label="Kontinent"><select value={region} onChange={event => filter('region', event.target.value)}>
          <option value="">Alle Kontinente</option>{catalogRegions.map(row => <option key={row}>{row}</option>)}
        </select></Field>
        <Field label="Land oder Ausgabegebiet"><select value={country} onChange={event => filter('land', event.target.value)}>
          <option value="">Alle Gebiete</option>{countries.map(row => <option key={row}>{row}</option>)}
        </select></Field>
        <Field label="Art der Ausgabe"><select value={kind} onChange={event => filter('art', event.target.value)}>
          <option value="">Alle Arten</option>{kindEntries.map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select></Field>
      </div>
      {Boolean(query || region || country || kind || value) && <div className="catalog-filter-actions">
        <button className="btn quiet compact" type="button" onClick={() => setParams({}, { replace: true })}>Filter zurücksetzen</button>
      </div>}
    </section>
    <section aria-labelledby="catalog-results">
      <h2 id="catalog-results" className="catalog-results-heading" tabIndex={-1} ref={heading} aria-live="polite">{integer.format(visible.length)} {visible.length === 1 ? 'Eintrag' : 'Einträge'}</h2>
      {!visible.length && <p className="panel content-panel">{validAmount ? 'Keine passenden Ausgaben. Such mit einem anderen Begriff oder prüfe den Nennwert.' : 'Gib als Nennwert eine positive Zahl ein, z. B. 20 oder 0,5.'}</p>}
      <div className="catalog-grid">
        {visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(entry => {
          const existing = matchingCatalogSeries(entry, index);
          return <CatalogCard key={entry.id} entry={entry} existing={existing} copies={existing ? own.get(existing.id) : undefined} openCountry={setInfoCountry} />;
        })}
      </div>
      {lastPage > 1 && <nav className="catalog-pager" aria-label="Katalogseiten">
        <button className="btn secondary compact" type="button" disabled={page === 1} onClick={() => paginate(page - 1)}>‹ Zurück</button>
        <span aria-live="polite">Seite {page} / {lastPage}</span>
        <button className="btn secondary compact" type="button" disabled={page === lastPage} onClick={() => paginate(page + 1)}>Weiter ›</button>
      </nav>}
    </section>
    {infoCountry && <CountryFactsDialog country={infoCountry} close={() => setInfoCountry(undefined)} />}
  </>;
}