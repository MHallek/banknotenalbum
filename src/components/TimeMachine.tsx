import { prepareNoteSearch } from '../lib/banknote-search';
import { useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { collectYears, decadeOf, edgePair, printYear, toggleComparison } from '../lib/chronology';
import type { Comparison } from '../lib/chronology';
import { de, formatDenomination, labelKey } from '../lib/model';
import type { Note, Series, Side } from '../lib/model';
import { useAlbumViewer, usePhotos } from '../lib/usePhotos';
import { facing } from '../lib/vitrine-geometry';
import { Icon } from './ui';
import { Vitrine } from './Vitrine';
import { useVitrinePhoto, VitrineOrbit } from './VitrineOrbit';
import type { OrbitRotation } from './VitrineOrbit';
import './TimeMachine.css';

type Entry = Note & { series: Series };
const sides = { front: 'Vorderseite', back: 'Rückseite' };
const positions = ['Schein 1', 'Schein 2'] as const;
const dateLabel = (year?: number) => printYear(year) ?? 'Ohne Druckjahr';
const title = (entry: Entry) => `${formatDenomination(entry.denomination)} · ${entry.series.currency}`;
const selectorLabel = (entry: Entry) => `${title(entry)} · ${entry.series.country} · ${entry.series.name}${entry.serial ? ` · ${entry.serial}` : ''}`;
const yearNumber = new Intl.NumberFormat('de-DE');
const pageSize = 18;
const compareNumber = (value: number) => yearNumber.format(value);
function matchesDecade(item: Entry, filter: string) {
  return !filter || (filter === 'unknown' ? printYear(item.year) === undefined : decadeOf(item.year) === Number(filter));
}

type Option = { id: string; label: string };

type Exhibit = { item: Entry; side: Side; opener: HTMLElement };

function CompareCard({ item, other, position, groups, rotation, rotate, change, open }: {
  item?: Entry; other: string; position: 0 | 1; groups: [number | undefined, Option[]][];
  rotation: OrbitRotation; rotate: (rotation: OrbitRotation) => void;
  change: (id: string) => void; open: (exhibit: Exhibit) => void;
}) {
  const viewer = useAlbumViewer();
  const orbitId = useId();
  const { photos, error, retry } = usePhotos(item?.id);
  const front = useVitrinePhoto(photos?.front);
  const back = useVitrinePhoto(photos?.back);
  const busy = Boolean(item && !error && (photos === undefined || front === undefined || back === undefined));
  const canOrbit = !error && front && back && typeof CSS !== 'undefined' && CSS.supports('transform-style', 'preserve-3d');
  const side = facing(rotation.yaw);
  // A single available photo stays visible even if the other model turns away from it.
  const visibleSide = front && !back ? 'front' : back && !front ? 'back' : side;
  const photo = visibleSide === 'front' ? front : back;
  const failed = Boolean(error || (!busy && !photo && (photos?.front || photos?.back)));
  const label = positions[position];
  const openLabel = `${label} in der Vitrine öffnen`;
  const openNote = (opener: HTMLElement) => { if (item) open({ item, side: visibleSide, opener }); };
  return <article className="tm-specimen" aria-label={label}>
    <label className="tm-choose"><span><b>{label}</b></span>
      <select aria-label={label} value={item?.id ?? ''} onChange={event => change(event.target.value)}>
        <option value="">Schein wählen …</option>
        {groups.map(([year, entries]) => <optgroup key={year ?? 'unknown'} label={String(dateLabel(year))}>
          {entries.map(entry => <option key={entry.id} value={entry.id} disabled={entry.id === other}>{entry.label}</option>)}
        </optgroup>)}
      </select>
    </label>
    <div className={`tm-picture${canOrbit ? ' is-orbit' : ''}`} aria-busy={busy}>
      {item && canOrbit && front && back ? <>
        <VitrineOrbit key={item.id} id={orbitId} front={front} back={back}
          comparison={{ rotation, onRotate: rotate, onOpen: openNote, openLabel }} />
        <span className="tm-orbit-open tm-enlarge" aria-hidden="true"><Icon name="search" size={14}/> Vitrine öffnen</span>
      </> : item && photo && !busy && !failed ? <button type="button" className="tm-photo-button" aria-label={openLabel}
        aria-haspopup="dialog" onClick={event => openNote(event.currentTarget)}>
        <img src={photo.url} alt={sides[visibleSide]} draggable={false}/><span className="tm-enlarge"><Icon name="search" size={14}/> Vitrine öffnen</span>
      </button> : <div className="tm-placeholder">
        <Icon name="image" size={23}/>
        {!item ? <span>Noch kein Schein gewählt</span> : busy ? <span role="status">Fotos werden geladen …</span>
          : <><span>{failed ? 'Fotos konnten nicht geladen werden.' : 'Keine Fotos hinterlegt'}</span>
            <div className="tm-placeholder-actions">
              {failed && <button className="tm-retry" type="button" onClick={retry}>Erneut versuchen</button>}
              <button className="tm-retry" type="button" aria-label={openLabel} aria-haspopup="dialog"
                onClick={event => openNote(event.currentTarget)}>Vitrine öffnen</button>
            </div></>}
      </div>}
    </div>
    {item && <div className="tm-specimen-meta"><div className="tm-specimen-title"><strong>{title(item)}</strong><span>{dateLabel(item.year)}</span></div>
      <p>{item.series.country} · {item.series.name}{item.serial && ` · ${item.serial}`}</p>
      {item[`${visibleSide}Motif`] && <p className="tm-motif">{item[`${visibleSide}Motif`]}</p>}
      {!viewer && <Link className="tm-text-link" to={`/schein/${encodeURIComponent(item.id)}`}>Schein bearbeiten <span aria-hidden="true">↗</span></Link>}
    </div>}
  </article>;
}

export function TimeMachine({ series, notes }: { series: Series[]; notes: Note[] }) {
  const viewer = useAlbumViewer();
  const [params] = useSearchParams();
  const entries = useMemo(() => {
    const index = new Map(series.map(item => [item.id, item]));
    return notes.flatMap(note => { const item = index.get(note.seriesId); return item ? [{ ...note, series: item }] : []; })
      .sort((a, b) => (printYear(a.year) ?? Infinity) - (printYear(b.year) ?? Infinity) || de.compare(selectorLabel(a), selectorLabel(b)) || de.compare(a.id, b.id));
  }, [series, notes]);
  const countries = useMemo(() => [...new Map(entries.map(item => [labelKey(item.series.country), item.series.country]))].sort(([, a], [, b]) => de.compare(a, b)), [entries]);
  const seededCountry = params.get('land') ?? '';
  const seededDecade = params.get('dekade') ?? '';
  const [country, setCountry] = useState(() => countries.some(([key]) => key === seededCountry) ? seededCountry : '');
  const [period, setPeriod] = useState(seededDecade);
  const [query, setQuery] = useState('');
  const [descending, setDescending] = useState(false);
  const [rotation, setRotation] = useState<OrbitRotation>({ yaw: 0, pitch: 0 });
  const side = facing(rotation.yaw);
  const [painted, setPainted] = useState(pageSize);
  const [exhibit, setExhibit] = useState<Exhibit>();
  const compare = useRef<HTMLElement>(null);
  const matches = useMemo(() => entries.filter(item => !country || labelKey(item.series.country) === country), [entries, country]);
  const decades = useMemo(() => [...new Set(matches.flatMap(item => { const decade = decadeOf(item.year); return decade === undefined ? [] : [decade]; }))].sort((a, b) => a - b), [matches]);
  const hasUnknown = matches.some(item => printYear(item.year) === undefined);
  const candidates = useMemo(() => matches.filter(item => matchesDecade(item, period)), [matches, period]);
  const findInChronicle = useMemo(() => prepareNoteSearch(candidates.map(note => ({ note, series: note.series }))), [candidates]);
  const visible = useMemo(() => {
    if (!query.trim()) return candidates;
    const hits = findInChronicle(query);
    return candidates.filter(note => hits.has(note.id));
  }, [candidates, findInChronicle, query]);
  const [selection, setSelection] = useState<Comparison>(() => edgePair(visible.length ? visible : entries));
  const compareOptions = useMemo<[number | undefined, Option[]][]>(() => collectYears(entries).map(([year, list]) => {
    const totals = new Map<string, number>();
    const seen = new Map<string, number>();
    const options = list.map(entry => {
      const label = selectorLabel(entry);
      totals.set(label, (totals.get(label) ?? 0) + 1);
      return { id: entry.id, label };
    });
    return [year, options.map(option => {
      if (totals.get(option.label) === 1) return option;
      const index = (seen.get(option.label) ?? 0) + 1;
      seen.set(option.label, index);
      return { ...option, label: `${option.label} (Exemplar ${index})` };
    })];
  }), [entries]);
  const left = entries.find(item => item.id === selection[0]);
  const right = entries.find(item => item.id === selection[1]);
  const actual: Comparison = [left?.id ?? '', right?.id ?? ''];
  const leftYear = printYear(left?.year), rightYear = printYear(right?.year);
  const delta = leftYear !== undefined && rightYear !== undefined ? Math.abs(leftYear - rightYear) : undefined;
  const dated = useMemo(() => entries.flatMap(item => printYear(item.year) ?? []), [entries]);
  const chronological = useMemo(() => {
    const grouped = collectYears(visible);
    const known = grouped.filter(([year]) => year !== undefined);
    return [...(descending ? known.reverse() : known), ...grouped.filter(([year]) => year === undefined)].flatMap(([, group]) => group);
  }, [visible, descending]);
  const timeline = useMemo(() => {
    const groups = collectYears(chronological.slice(0, painted));
    if (!descending) return groups;
    return [...groups.filter(([year]) => year !== undefined).reverse(), ...groups.filter(([year]) => year === undefined)];
  }, [chronological, painted, descending]);
  function change(index: 0 | 1, id: string) {
    if (id && id === actual[1 - index]) return;
    setSelection(index === 0 ? [id, actual[1]] : [actual[0], id]);
  }
  function jumpToCompare() {
    compare.current?.focus({ preventScroll: true });
    compare.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  // Bei einem Link aus der Statistik kann ein Jahrzehnt gewählt sein, das im
  // Album nicht mehr existiert. Die Auswahl bleibt sichtbar und löschbar.
  const periodListed = !period || (period === 'unknown' ? hasUnknown : decades.some(value => String(value) === period));
  return <div className="tm-page">
    {!entries.length ? <section className="panel empty-state"><h2>Hier beginnt deine Sammlung</h2><p>{viewer ? 'Für diese Sammlung sind noch keine vergleichbaren Scheine eingetragen.' : 'Füge einen Schein hinzu. Sobald du zwei Banknoten hast, kannst du sie nebeneinander ansehen.'}</p>{!viewer && <Link className="btn primary" to="/neu">Schein hinzufügen</Link>}</section> : <>
      <section className="tm-compare" ref={compare} tabIndex={-1} aria-labelledby="tm-compare-title">
        <header className="tm-section-head"><div><h2 id="tm-compare-title">Zwei Scheine vergleichen</h2>
          <p className="tm-compare-years">{dated.length ? <><strong>{dated[0] === dated[dated.length - 1] ? dated[0] : `${dated[0]}–${dated[dated.length - 1]}`}</strong> {viewer ? 'Druckjahre der Sammlung' : 'Druckjahre deiner Sammlung'}</> : 'Noch keine Druckjahre eingetragen'}</p></div>
          {left && right && <p className="tm-time-gap" role="status">{delta === undefined ? 'Nicht beide Druckjahre bekannt' : delta === 0 ? 'Gleiches Druckjahr' : `${compareNumber(delta)} ${delta === 1 ? 'Jahr' : 'Jahre'} Abstand`}</p>}
        </header>
        <div className="tm-actions">
          <div className="tm-side-switch" role="group" aria-label="Ansicht für beide Banknoten">
            <button type="button" aria-pressed={side === 'front'} onClick={() => setRotation({ yaw: 0, pitch: 0 })}>Vorderseite</button>
            <button type="button" aria-pressed={side === 'back'} onClick={() => setRotation({ yaw: 180, pitch: 0 })}>Rückseite</button>
          </div>
          <div className="tm-quick-actions">
            {left && right && <button className="tm-action" type="button" onClick={() => setSelection([right.id, left.id])}><span aria-hidden="true">⇆</span> Tauschen</button>}
            {visible.filter(item => printYear(item.year) !== undefined).length > 1 && <button className="tm-action" type="button" onClick={() => setSelection(edgePair(visible))}>Ältester &amp; jüngster</button>}
          </div>
        </div>
        <p className="tm-compare-hint">3D-Modelle drehen sich beim Ziehen gemeinsam. Ein Klick oder Tipp öffnet die Vitrine.</p>
        <div className="tm-specimens">
          <CompareCard position={0} item={left} other={actual[1]} groups={compareOptions} rotation={rotation} rotate={setRotation} change={id => change(0, id)} open={setExhibit}/>
          <CompareCard position={1} item={right} other={actual[0]} groups={compareOptions} rotation={rotation} rotate={setRotation} change={id => change(1, id)} open={setExhibit}/>
        </div>
        {entries.length === 1 && <p className="tm-after-compare">Du hast bisher einen Schein. {!viewer && <Link className="tm-text-link" to="/neu">Zweiten Schein hinzufügen</Link>}</p>}
      </section>
      <section className="panel tm-archive" aria-labelledby="tm-archive-title">
        <header className="tm-section-head"><div><h2 id="tm-archive-title">Druckjahre entdecken</h2></div></header>
        <div className="tm-filters">
          <label><span>Ausgabegebiet</span><select value={country} onChange={event => { setCountry(event.target.value); setPeriod(''); setPainted(pageSize); }}>
            <option value="">Alle Gebiete</option>{countries.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select></label>
          <label><span>Druckjahrzehnt</span><select value={period} onChange={event => { setPeriod(event.target.value); setPainted(pageSize); }}>
            <option value="">Alle Jahre</option>{decades.map(value => <option key={value} value={value}>{value}–{value + 9}</option>)}
            {(hasUnknown || period === 'unknown') && <option value="unknown">Ohne Druckjahr</option>}
            {!periodListed && period !== 'unknown' && <option value={period}>Keine Scheine im gewählten Jahrzehnt</option>}
          </select></label>
          <label className="tm-query"><span>Chronik durchsuchen</span><input value={query} onChange={event => { setQuery(event.target.value); setPainted(pageSize); }} type="search" placeholder="Serie, Jahr, Motiv …"/></label>
          <label><span>Sortierung</span><select value={descending ? 'desc' : 'asc'} onChange={event => { setDescending(event.target.value === 'desc'); setPainted(pageSize); }}><option value="asc">Älteste zuerst</option><option value="desc">Neueste zuerst</option></select></label>
        </div>
        <div className="tm-result"><p role="status">{compareNumber(visible.length)} {visible.length === 1 ? 'Schein' : 'Scheine'}</p>
          {(country || period || query) && <button className="tm-text-link" type="button" onClick={() => { setCountry(''); setPeriod(''); setQuery(''); setPainted(pageSize); }}>Filter zurücksetzen</button>}
          {(left || right) && <button className="tm-text-link" type="button" onClick={jumpToCompare}>Zum Vergleich <span aria-hidden="true">↑</span></button>}
        </div>
        {visible.length ? <ol className="tm-timeline">
          {timeline.map(([year, list]) => <li className="tm-era" key={year ?? 'unknown'}>
            <h3>{dateLabel(year)}</h3><ul>{list.map(item => {
              const index = actual.indexOf(item.id);
              return <li key={item.id}><button type="button" className="tm-pick" aria-pressed={index >= 0} onClick={() => setSelection(toggleComparison(actual, item.id))}>
                <span className="tm-pick-description"><strong>{title(item)}</strong><small>{item.series.country} · {item.series.name}{item.serial && ` · ${item.serial}`}</small></span>
                <span className="tm-pick-status">{index === -1 ? '+ Vergleichen' : `${positions[index]} gewählt`}</span>
              </button></li>;
            })}</ul>
          </li>)}
        </ol> : <p className="tm-no-results">Für diese Filter wurden keine Scheine gefunden.</p>}
        {visible.length > painted && <button type="button" className="btn secondary" onClick={() => setPainted(n => n + pageSize)}>Mehr Scheine anzeigen</button>}
      </section>
    </>}
    {exhibit && <Vitrine key={exhibit.item.id} series={exhibit.item.series}
      notes={notes.filter(note => note.seriesId === exhibit.item.seriesId)} startId={exhibit.item.id} startSide={exhibit.side}
      close={() => { setExhibit(undefined); if (exhibit.opener.isConnected) exhibit.opener.focus({ preventScroll: true }); }} />}
  </div>;
}
