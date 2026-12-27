import { useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { addCatalogTarget, errorText } from '../lib/db';
import { de, formatDenomination } from '../lib/model';
import type { Note, Series } from '../lib/model';
import {
  catalog, catalogCollectionIndex, catalogKinds, catalogNotePath, catalogRegions, catalogTotals,
  catalogValue, matchingCatalogSeries, searchCatalog,
} from '../lib/catalog';
import type { CatalogEntry } from '../lib/catalog';
import { albumPath, ErrorMessage, Field, Icon, PageTitle } from './ui';
import './Catalog.css';

const PAGE_SIZE = 15;
const integer = new Intl.NumberFormat('de-DE');
const kindEntries = Object.entries(catalogKinds);
type Filter = 'q' | 'region' | 'land' | 'art' | 'wert';

function CatalogCard({ entry, existing, copies }: { entry: CatalogEntry; existing?: Series; copies?: Set<string> }) {
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const owned = entry.expected.filter(value => copies?.has(value)).length;
  async function add() {
    if (saving || existing || notice) return;
    setSaving(true); setError('');
    try {
      await addCatalogTarget(entry, entry.expected);
      setNotice('Sammelziel gespeichert. Es wurden keine Scheine eingetragen.');
    } catch (err) { setError(errorText(err)); }
    finally { setSaving(false); }
  }
  return <article className="panel catalog-card">
    <div className="catalog-card-meta"><span>{entry.country}</span>{entry.code && <span className="catalog-code">{entry.code}</span>}</div>
    <h2>{entry.name}</h2>
    <p className="catalog-card-sub">{entry.currency} · {catalogKinds[entry.kind]}</p>
    <p className="catalog-values-label">Nennwert wählen, um einen eigenen Schein einzutragen:</p>
    <ul className="catalog-values" aria-label={`Nennwerte: ${entry.name}`}>
      {entry.expected.map(value => <li key={value}><Link to={catalogNotePath(entry, value)}
        className={copies?.has(value) ? 'catalog-value is-owned' : 'catalog-value'}
        aria-label={`${formatDenomination(value)} ${entry.code || entry.currency} eintragen · ${entry.name}${copies?.has(value) ? ' (bereits mindestens ein Exemplar im Album)' : ''}`}>
        {copies?.has(value) && <span aria-hidden="true">✓</span>}{formatDenomination(value)}
      </Link></li>)}
    </ul>
    <div className="catalog-card-actions">
      {existing ? <><Link className="btn secondary compact" to={albumPath(existing.id)}>Im Album öffnen</Link>
        <p className="muted text-sm">{owned} / {entry.expected.length} Katalogwerte eingetragen</p></>
        : <button className="btn secondary compact" type="button" disabled={saving || Boolean(notice)} onClick={() => void add()}>
          <Icon name="plus" size={16} /> {saving ? 'Wird gespeichert …' : 'Als Sammelziel übernehmen'}
        </button>}
      {existing && !existing.expected.length && <Link className="btn quiet compact"
        to={`/serie/${existing.id}?${new URLSearchParams({ katalog: entry.id })}`}>Soll-Nennwerte vorschlagen</Link>}
      <a className="catalog-source text-sm" href={entry.source} target="_blank" rel="noopener noreferrer"
        aria-label={`Quelle zu ${entry.name} (öffnet in neuem Tab)`}>Quelle ↗</a>
    </div>
    {notice && <p role="status" className="catalog-saved text-sm">{notice}</p>}
    <ErrorMessage text={error} />
  </article>;
}

export function Catalog({ series, notes }: { series: Series[]; notes: Note[] }) {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const region = params.get('region') ?? '';
  const country = params.get('land') ?? '';
  const kind = params.get('art') ?? '';
  const value = params.get('wert') ?? '';
  const heading = useRef<HTMLHeadingElement>(null);
  const countries = useMemo(() => [...new Set(catalog.filter(row => !region || row.region === region).map(row => row.country))].sort(de.compare), [region]);
  const visible = useMemo(() => searchCatalog({ query, country, region, kind, value }), [query, country, region, kind, value]);
  const index = useMemo(() => catalogCollectionIndex(series), [series]);
  const own = useMemo(() => {
    const out = new Map<string, Set<string>>();
    for (const note of notes) {
      const values = out.get(note.seriesId) ?? new Set<string>();
      values.add(note.denomination); out.set(note.seriesId, values);
    }
    return out;
  }, [notes]);
  const lastPage = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const requested = Number(params.get('seite') ?? 1);
  const page = Number.isSafeInteger(requested) ? Math.max(1, Math.min(lastPage, requested)) : 1;
  const validAmount = !value.trim() || Boolean(catalogValue(value));
  function filter(key: Filter, nextValue: string) {
    const next = new URLSearchParams(params);
    if (nextValue) next.set(key, nextValue); else next.delete(key);
    if (key === 'region') next.delete('land');
    next.delete('seite');
    setParams(next, { replace: true });
  }
  function paginate(nextPage: number) {
    const next = new URLSearchParams(params);
    if (nextPage > 1) next.set('seite', String(nextPage)); else next.delete('seite');
    setParams(next, { replace: true });
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
  }
  return <>
    <PageTitle kicker="NACHSCHLAGEWERK" title="Weltkatalog" description="Finde heraus, zu welcher Ausgabe dein Schein passen könnte. Der Katalog und deine Sammlung bleiben getrennt." />
    <section className="panel catalog-intro" aria-label="Umfang des Weltkatalogs">
      <div className="catalog-counts">
        <span><strong>{integer.format(catalogTotals.areas)}</strong> Länder und Ausgabegebiete</span>
        <span><strong>{integer.format(catalogTotals.entries)}</strong> Serien und Ausgaben</span>
        <span><strong>{integer.format(catalogTotals.values)}</strong> Nennwerte je Ausgabe</span>
      </div>
      <p>Vergleiche Land oder Währung, Zahl und Motiv mit der verlinkten Quelle. <strong>Teilauswahl</strong> heißt, dass im Katalog nicht alle Werte belegt sind. <strong>Mehrere Ausgaben</strong> bündelt Nennwerte, die keiner einzelnen Serie zugeordnet sind.</p>
      <p className="muted text-sm">Historische Varianten, Notgeld und Kleinauflagen sind nicht vollständig erfasst. Die Kategorien sagen nichts über den heutigen Zahlungsstatus.</p>
    </section>
    <section className="panel catalog-filters" aria-label="Weltkatalog filtern">
      <div className="fields-grid">
        <Field label="Land, Währung oder Serie suchen"><input type="search" value={query} maxLength={100}
          onChange={event => filter('q', event.target.value)} placeholder="z. B. Japan, BBK3 oder HSBC 2018" /></Field>
        <Field label="Nennwert" hint="Die Zahl auf dem Schein, ohne Währungssymbol."><input inputMode="decimal" value={value} maxLength={30}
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
      {Boolean(query || region || country || kind || value) && <button className="btn quiet compact" type="button" onClick={() => setParams({}, { replace: true })}>Filter zurücksetzen</button>}
    </section>
    <section aria-labelledby="catalog-results">
      <h2 id="catalog-results" className="catalog-results-heading" tabIndex={-1} ref={heading} aria-live="polite">{integer.format(visible.length)} {visible.length === 1 ? 'Eintrag' : 'Einträge'}</h2>
      {!visible.length && <p className="panel content-panel">{validAmount ? 'Keine passenden Ausgaben. Such mit einem anderen Begriff oder prüfe den Nennwert.' : 'Gib als Nennwert eine positive Zahl ein, z. B. 20 oder 0,5.'}</p>}
      <div className="catalog-grid">
        {visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(entry => {
          const existing = matchingCatalogSeries(entry, index);
          return <CatalogCard key={entry.id} entry={entry} existing={existing} copies={existing ? own.get(existing.id) : undefined} />;
        })}
      </div>
      {lastPage > 1 && <nav className="catalog-pager" aria-label="Katalogseiten">
        <button className="btn secondary compact" type="button" disabled={page === 1} onClick={() => paginate(page - 1)}>‹ Zurück</button>
        <span aria-live="polite">Seite {page} / {lastPage}</span>
        <button className="btn secondary compact" type="button" disabled={page === lastPage} onClick={() => paginate(page + 1)}>Weiter ›</button>
      </nav>}
    </section>
  </>;
}
