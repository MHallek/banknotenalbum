import { useEffect, useId, useMemo, useRef, useState } from 'react';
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
import { banknoteProfile, countSeriesProfiles, profileCount } from '../lib/catalogProfiles';
import './Catalog.css';

const PAGE_SIZE = 15;
const integer = new Intl.NumberFormat('de-DE');
const kindEntries = Object.entries(catalogKinds);
type Filter = 'q' | 'region' | 'land' | 'art' | 'wert' | 'steckbrief';

function ProfileDialog({ entry, value, close }: { entry: CatalogEntry; value: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const dismiss = useRef<HTMLButtonElement>(null);
  const titleId = useId();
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
    onCancel={event => { event.preventDefault(); closeDialog(); }}>
    <div className="bank-profile-content">
      <header className="bank-profile-header">
        <div><p className="eyebrow">Steckbrief · {entry.country}</p><h2 id={titleId}>{name}</h2></div>
        <button ref={dismiss} type="button" className="btn secondary compact" onClick={closeDialog}>Schließen</button>
      </header>
      <p className="bank-profile-series">{entry.name}</p>
      {data ? <>
        {(data.front || data.back) && <dl className="bank-profile-facts">
          {data.front && <div><dt>Vorderseite</dt><dd>{data.front}</dd></div>}
          {data.back && <div><dt>Rückseite</dt><dd>{data.back}</dd></div>}
        </dl>}
        {data.detail && <p className="bank-profile-detail">{data.detail}</p>}
        <p className="bank-profile-reference">Belegt durch <a href={data.reference.url} target="_blank" rel="noopener noreferrer">{data.reference.name} ↗</a></p>
      </> : <>
        <p className="bank-profile-empty">Für diesen Nennwert ist noch kein belegter Steckbrief hinterlegt.</p>
        <p className="bank-profile-reference"><a href={entry.source} target="_blank" rel="noopener noreferrer">Quelle zum Katalogeintrag ↗</a></p>
      </>}
      <footer className="bank-profile-actions"><Link className="btn primary" to={catalogNotePath(entry, value)} onClick={closeDialog}>Schein ins Album eintragen</Link></footer>
    </div>
  </dialog>;
}

function CatalogCard({ entry, existing, copies }: { entry: CatalogEntry; existing?: Series; copies?: Set<string> }) {
  const [selectedValue, setSelectedValue] = useState<string | null>(null);
  const described = countSeriesProfiles(entry.id, entry.expected);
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
    <p className="catalog-values-label">Nennwert antippen für Details.</p>
    <ul className="catalog-values" aria-label={`Nennwerte: ${entry.name}`}>
      {entry.expected.map(value => {
        const hasProfile = Boolean(banknoteProfile(entry.id, value));
        const ownedValue = copies?.has(value);
        return <li key={value}><button type="button" aria-haspopup="dialog" onClick={() => setSelectedValue(value)}
          className={`catalog-value${ownedValue ? ' is-owned' : ''}${hasProfile ? ' has-profile' : ''}`}
          aria-label={`${formatDenomination(value)} ${entry.code || entry.currency} · ${hasProfile ? 'Steckbrief' : 'Katalogdetails'}${ownedValue ? ' · im Album' : ''}`}>
          {ownedValue && <span aria-hidden="true">✓</span>}{formatDenomination(value)}
          {hasProfile && <span aria-hidden="true" className="catalog-profile-dot" />}
        </button></li>;
      })}
    </ul>
    {described > 0 && <p className="catalog-profile-coverage">{described} / {entry.expected.length} mit belegtem Steckbrief</p>}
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
    {selectedValue !== null && <ProfileDialog entry={entry} value={selectedValue} close={() => setSelectedValue(null)} />}
  </article>;
}

export function Catalog({ series, notes }: { series: Series[]; notes: Note[] }) {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const region = params.get('region') ?? '';
  const country = params.get('land') ?? '';
  const kind = params.get('art') ?? '';
  const value = params.get('wert') ?? '';
  const onlyProfiles = params.get('steckbrief') === '1';
  const heading = useRef<HTMLHeadingElement>(null);
  const countries = useMemo(() => [...new Set(catalog.filter(row => !region || row.region === region).map(row => row.country))].sort(de.compare), [region]);
  const visible = useMemo(() => {
    const matching = searchCatalog({ query, country, region, kind, value });
    if (!onlyProfiles) return matching;
    const amount = catalogValue(value);
    return matching.filter(row => amount ? Boolean(banknoteProfile(row.id, amount)) : countSeriesProfiles(row.id, row.expected) > 0);
  }, [query, country, region, kind, value, onlyProfiles]);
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
        <span><strong>{integer.format(catalogTotals.values)}</strong> Nennwerte im Katalog</span>
        <span className="catalog-profile-counter"><strong>{integer.format(profileCount)}</strong> belegte Steckbriefe</span>
      </div>
      <p>Tippe einen Nennwert an. Ein goldener Punkt markiert einen Steckbrief mit Quelle. <strong>Teilauswahl</strong> heißt, dass im Katalog nicht alle Werte belegt sind. <strong>Mehrere Ausgaben</strong> bündelt Nennwerte, die keiner einzelnen Serie zugeordnet sind.</p>
      <p className="muted text-sm">Historische Varianten, Notgeld und Kleinauflagen sind nicht vollständig erfasst. Die Kategorien sagen nichts über den heutigen Zahlungsstatus.</p>
    </section>
    <section className="panel catalog-filters" aria-label="Weltkatalog filtern">
      <div className="fields-grid">
        <Field label="Land, Währung, Serie oder Motiv suchen"><input type="search" value={query} maxLength={100}
          onChange={event => filter('q', event.target.value)} placeholder="z. B. Japan, BBK3 oder Hokusai" /></Field>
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
      <div className="catalog-filter-actions">
        <label className="catalog-profile-toggle"><input type="checkbox" checked={onlyProfiles}
          onChange={event => filter('steckbrief', event.target.checked ? '1' : '')} /> Nur Ausgaben mit Steckbrief</label>
        {Boolean(query || region || country || kind || value || onlyProfiles) && <button className="btn quiet compact" type="button" onClick={() => setParams({}, { replace: true })}>Filter zurücksetzen</button>}
      </div>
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
