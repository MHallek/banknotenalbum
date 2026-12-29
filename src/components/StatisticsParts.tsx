import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { nextGoals, newNotePath, number, percent, UNKNOWN } from '../lib/analytics';
import type { Bin, Bucket, DataRow, Facet } from '../lib/analytics';
import { compareDecimals, de, formatDenomination, formatEur } from '../lib/model';
import type { Note, Series, SeriesGroup } from '../lib/model';
import { biggestGaps, qualityLabels } from '../lib/statistics-tools';
import type { Quality } from '../lib/statistics-tools';

export const fmt = (n: number) => number.format(n);
export const levels = ['Ausgabegebiet', 'Währung / Epoche', 'Serie', 'Nennwert'];
const plurals = ['Ausgabegebiete', 'Währungen / Epochen', 'Serien', 'Nennwerte'];
export type OpenRow = (row: DataRow) => void;
export type Destination = { title: string; links: { label: string; to: string }[]; notes: readonly Note[] };
export type OpenNote = (note: Note, pool: readonly Note[]) => void;

export function noteLabel(note: Note, series?: Series) {
  return `${formatDenomination(note.denomination)}${series ? ` ${series.currency}` : ''}${note.year ? ` · ${note.year}` : ''}${note.serial ? ` · ${note.serial}` : ''}`;
}

export function SectionHead({ title, text }: { title: string; text?: string }) {
  return <header className="ins-section-head"><h2>{title}</h2>{text && <p>{text}</p>}</header>;
}

export function DestinationMenu({ target, close, groupIndex, openNote }: { target: Destination; close: () => void; groupIndex: ReadonlyMap<string, SeriesGroup>; openNote: OpenNote }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [noteId, setNoteId] = useState(target.notes[0]?.id ?? '');
  useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal(); }, []);
  return <dialog ref={dialog} className="ins-dialog ins-screen" aria-labelledby={title} onClose={close}>
    <header className="ins-line"><div><h2 id={title}>Öffnen in …</h2><p>{target.title}</p></div><form method="dialog"><button type="submit" className="ins-icon" aria-label="Schließen">×</button></form></header>
    <div className="ins-destinations">{target.links.map(link => <Link className="ins-button" key={link.to} to={link.to} onClick={() => dialog.current?.close()}>{link.label} <span aria-hidden="true">↗</span></Link>)}</div>
    {!!target.notes.length && <div className="ins-destination-note">
      {target.notes.length > 1 && <label>Exemplar für die Vitrine<select value={noteId} onChange={e => setNoteId(e.target.value)}>{target.notes.map((note, i) => <option key={note.id} value={note.id}>{i + 1}. {noteLabel(note, groupIndex.get(note.seriesId)?.series)}</option>)}</select></label>}
      <button type="button" className="ins-button" onClick={() => {
        const note = target.notes.find(item => item.id === noteId);
        if (note) { dialog.current?.close(); openNote(note, target.notes); }
      }}>Sammlervitrine öffnen <span aria-hidden="true">↗</span></button>
    </div>}
  </dialog>;
}

function OpenIcon({ label, open }: { label: string; open: () => void }) {
  return <button type="button" className="ins-icon ins-screen" aria-haspopup="dialog" aria-label={`Öffnen in …: ${label}`} title="Öffnen in …" onClick={open}>↗</button>;
}

function Pager({ page, pages, change, label }: { page: number; pages: number; change: (n: number) => void; label: string }) {
  if (pages < 2) return null;
  return <div className="ins-pager ins-screen" role="group" aria-label={label}>
    <button type="button" className="ins-icon" onClick={() => change(page - 1)} disabled={page === 0} aria-label={`${label}: vorherige Seite`}>←</button>
    <span>{fmt(page + 1)} / {fmt(pages)}</span>
    <button type="button" className="ins-icon" onClick={() => change(page + 1)} disabled={page + 1 >= pages} aria-label={`${label}: nächste Seite`}>→</button>
  </div>;
}

export function Bins({ bins, kind, active, choose, open }: { bins: Bin[]; kind: Facet; active?: Bucket; choose: (value: Bucket) => void; open: (bin: Bin) => void }) {
  const points = bins.filter(bin => bin.key !== UNKNOWN && (bin.count > 0 || bin.key === active));
  const unknown = bins.find(bin => bin.key === UNKNOWN);
  const chunk = kind === 'decade' ? 5 : 6;
  const pages = Math.ceil(points.length / chunk);
  const [saved, setPage] = useState<number>();
  const found = points.findIndex(bin => bin.key === active);
  const page = Math.max(0, Math.min(saved ?? (found >= 0 ? Math.floor(found / chunk) : kind === 'decade' ? pages - 1 : 0), pages - 1));
  const ceiling = Math.max(1, ...points.map(bin => bin.count));
  const showUnknown = unknown && (unknown.count > 0 || active === UNKNOWN);
  function line(bin: Bin, pill = false) {
    return <li className={`ins-bar-row${pill ? ' ins-missing-bin' : ''}`} key={bin.key}>
      <button type="button" className="ins-bar" aria-label={`${bin.label}: ${fmt(bin.count)} Exemplare`} aria-pressed={active === bin.key} onClick={() => choose(bin.key)}>
        <span className="ins-bar-label">{active === bin.key && <span aria-hidden="true" className="ins-check">✓ </span>}{bin.label}</span>
        {!pill && <span className="ins-track" aria-hidden="true"><i style={{ width: `${bin.count / ceiling * 100}%` }}/></span>}
        <strong>{fmt(bin.count)}</strong>
      </button><OpenIcon label={bin.label} open={() => open(bin)}/>
    </li>;
  }
  return <>
    {!!points.length && <p className="ins-scale" aria-hidden="true">0–{fmt(ceiling)} Exemplare je Balken</p>}
    {points.length || showUnknown ? <ul className="ins-bars">{points.slice(page * chunk, (page + 1) * chunk).map(bin => line(bin))}{unknown && showUnknown && line(unknown, true)}</ul> : <p className="ins-muted">Keine passenden Exemplare.</p>}
    <Pager page={page} pages={pages} change={setPage} label={kind === 'decade' ? 'Druckjahrzehnte' : kind === 'condition' ? 'Zustandsnoten' : 'Wertklassen'}/>
  </>;
}

type Sort = 'label' | 'copies' | 'target' | 'distinct' | 'value';
type Order = { key: Sort; asc: boolean };
const defaultOrder: Order = { key: 'copies', asc: false };
function sortedRows(rows: readonly DataRow[], { key, asc }: Order) {
  const score = (row: DataRow) => key === 'copies' ? row.matched.copies : key === 'distinct' ? row.distinct
    : key === 'target' ? (row.metrics.total ? row.metrics.owned / row.metrics.total : undefined)
    : key === 'value' ? (row.matched.valued ? row.matched.cents : undefined) : undefined;
  return [...rows].sort((a, b) => {
    const name = a.denomination && b.denomination ? compareDecimals(a.denomination, b.denomination) : de.compare(a.label, b.label);
    if (key === 'label') return asc ? name : -name;
    const x = score(a), y = score(b);
    if (x === undefined) return y === undefined ? name : 1;
    if (y === undefined) return -1;
    return x === y ? name : (x < y ? -1 : 1) * (asc ? 1 : -1);
  });
}

export function Ranking({ rows, level, drill, open }: { rows: DataRow[]; level: number; drill: (key: string) => void; open: OpenRow }) {
  const [mode, setMode] = useState<'copies' | 'value'>('copies');
  const ranked = sortedRows(rows, { key: mode, asc: false }).filter(row => mode === 'copies' ? row.matched.copies : row.matched.valued).slice(0, 5);
  return <><div className="ins-segments ins-screen" role="group" aria-label="Ranking-Kennzahl">
    <button type="button" aria-pressed={mode === 'copies'} onClick={() => setMode('copies')}>Anzahl</button>
    <button type="button" aria-pressed={mode === 'value'} onClick={() => setMode('value')}>EUR-Wert</button>
  </div><p className="ins-scale">{plurals[level]} · nach {mode === 'copies' ? 'Anzahl' : 'Schätzwert'}</p>
  {ranked.length ? <ol className="ins-ranked">{ranked.map((row, i) => {
    const label = <><span className="ins-rank-index" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span><span>{row.label}</span><strong>{mode === 'copies' ? fmt(row.matched.copies) : formatEur(row.matched.cents)}</strong></>;
    return <li className="ins-bar-row" key={row.key}>{level < 3 ? <button className="ins-rank-row" type="button" onClick={() => drill(row.key)}>{label}</button> : <div className="ins-rank-row">{label}</div>}<OpenIcon label={row.label} open={() => open(row)}/></li>;
  })}</ol> : <p className="ins-muted">Keine Angaben in dieser Auswahl.</p>}</>;
}

export function ProgressRing({ owned, total }: { owned: number; total: number }) {
  const value = percent(owned, total);
  return <span className="ins-ring" aria-hidden="true">
    <svg viewBox="0 0 72 72"><circle cx="36" cy="36" r="30" className="ins-ring-track"/>
      {owned > 0 && total > 0 && <circle cx="36" cy="36" r="30" pathLength="100" strokeDasharray={`${owned / total * 100} 100`} className="ins-ring-fill" transform="rotate(-90 36 36)"/>}
    </svg><strong>{value === undefined ? '–' : `${value} %`}</strong>
  </span>;
}

export function Goals({ groups, complete, targets, readOnly, seriesLink, preview = false, onSeeAll, showAll = false, onToggleAll }: {
  groups: readonly SeriesGroup[]; complete: number; targets: number; readOnly: boolean; seriesLink: (id: string) => string;
  preview?: boolean; onSeeAll?: () => void; showAll?: boolean; onToggleAll?: () => void;
}) {
  const [mode, setMode] = useState<'all' | 'close' | 'gaps'>('all');
  const [startedOnly, setStartedOnly] = useState(false);
  const items = useMemo(() => {
    const close = nextGoals(groups);
    const gaps = biggestGaps(groups, false);
    if (!preview && mode === 'close') return close;
    if (!preview && mode === 'gaps') return startedOnly ? gaps.filter(({ group }) => group.metrics.owned > 0) : gaps;
    return [...close, ...gaps.filter(({ group }) => !group.metrics.owned).reverse()];
  }, [groups, mode, preview, startedOnly]);
  const shown = preview ? items.slice(0, 3) : showAll ? items : items.slice(0, 8);
  const title = preview ? 'Sammelziele' : 'Unvollständige Serien';
  return <section className="ins-surface ins-goals" aria-label={title}>
    <div className="ins-line"><SectionHead title={title} text={targets ? `${fmt(complete)} von ${fmt(targets)} Serien mit Soll sind komplett.` : 'In diesem Bereich sind noch keine Soll-Nennwerte festgelegt.'}/>
      {preview && items.length > 0 && <button type="button" className="ins-text ins-screen" onClick={onSeeAll}>Alle anzeigen <span aria-hidden="true">→</span></button>}
    </div>
    {!preview && !!targets && <div className="ins-segments ins-screen" role="group" aria-label="Sammelziele anzeigen">
      <button type="button" aria-pressed={mode === 'all'} onClick={() => setMode('all')}>Alle offenen</button>
      <button type="button" aria-pressed={mode === 'close'} onClick={() => setMode('close')}>Fast komplett</button>
      <button type="button" aria-pressed={mode === 'gaps'} onClick={() => setMode('gaps')}>Größte Lücken</button>
    </div>}
    {!preview && mode === 'gaps' && <label className="ins-check-label ins-screen"><input type="checkbox" checked={startedOnly} onChange={event => setStartedOnly(event.target.checked)}/> Nur begonnene Serien</label>}
    {shown.length > 0 ? <ol className="ins-goal-list">{shown.map(({ group, missing }) => <li key={group.series.id}>
      <div className="ins-goal-name"><Link className="ins-text" to={seriesLink(group.series.id)}>{group.series.name}</Link><small>{group.series.country} · {group.series.currency}</small></div>
      <div className="ins-goal-meter"><strong className="ins-goal-count">{fmt(group.metrics.owned)} / {fmt(group.metrics.total)}</strong>
        <progress max={group.metrics.total} value={group.metrics.owned} aria-label={`Sammelziel: ${group.series.name}`}/></div>
      {!preview && <div className="ins-goal-links">{missing.slice(0, 3).map(value => readOnly ? <span className="ins-chip" key={value}>{formatDenomination(value)}</span> : <Link className="ins-chip" key={value} to={newNotePath(group.series.id, value)} aria-label={`${formatDenomination(value)} zu ${group.series.name} hinzufügen`}>+ {formatDenomination(value)}</Link>)}
        {missing.length > 3 && <Link className="ins-chip" to={seriesLink(group.series.id)}>+{fmt(missing.length - 3)} mehr</Link>}</div>}
    </li>)}</ol> : targets ? <p className="ins-muted">{!preview && mode === 'close' ? 'Keine begonnenen Serien mit offenen Lücken.' : 'In dieser Auswahl gibt es keine offenen Lücken.'}</p> : !readOnly ? <Link className="ins-button ins-screen" to="/serie/neu">Sammelziel anlegen</Link> : null}
    {!preview && items.length > 8 && <button type="button" className="ins-text ins-screen" aria-pressed={showAll} onClick={onToggleAll}>{showAll ? 'Weniger anzeigen' : `Alle ${fmt(items.length)} anzeigen`}</button>}
  </section>;
}

export function RowsTable({ rows, level, drill, open, readOnly, seriesLink }: { rows: DataRow[]; level: number; drill: (key: string) => void; open: OpenRow; readOnly: boolean; seriesLink: (id: string) => string }) {
  const [order, setOrder] = useState<Order>(defaultOrder);
  const [saved, setPage] = useState(0);
  const available = useMemo(() => sortedRows(rows, order), [rows, order]);
  const size = 8, pages = Math.ceil(available.length / size);
  const page = Math.max(0, Math.min(saved, pages - 1));
  const headers: [Sort, string][] = [['label', 'Name'], ['copies', 'Exemplare'], ['target', 'Ziel'], ...(level < 3 ? [['distinct', 'Nennwerte'] as [Sort, string]] : []), ['value', 'EUR-Wert']];
  return <section className="ins-surface" aria-label="Detailtabelle" id="stat-details">
    <SectionHead title={`${plurals[level]} im Detail`} text={level < 3 ? 'Wähle einen Namen, um die nächste Ebene zu öffnen.' : 'Nennwerte der gewählten Serie, einschließlich fehlender Soll-Plätze.'}/>
    {available.length ? <><p className="ins-scroll-hint ins-muted ins-screen">Seitlich wischen für weitere Spalten und Aktionen →</p>
      <div className="ins-table-scroll" tabIndex={0} role="region" aria-label={`Sortierbare Tabelle: ${plurals[level]}`}>
        <table className="ins-table"><colgroup>{headers.map(([key]) => <col className={`ins-col-${key}`} key={key}/>)}<col className="ins-col-action"/></colgroup>
          <thead><tr>{headers.map(([key, label]) => <th key={key} scope="col" aria-sort={order.key === key ? (order.asc ? 'ascending' : 'descending') : undefined}>
            <button type="button" onClick={() => { setOrder({ key, asc: order.key === key ? !order.asc : key === 'label' }); setPage(0); }}>{label} <span aria-hidden="true">{order.key === key ? order.asc ? '↑' : '↓' : '↕'}</span></button>
          </th>)}<th scope="col" className="ins-screen"><span className="sr-only">Öffnen in …</span></th></tr></thead>
          <tbody>{available.slice(page * size, (page + 1) * size).map(row => <tr key={row.key}>
            <th scope="row">{level < 3 ? <button type="button" className="ins-text" onClick={() => drill(row.key)}>{row.label} <span className="ins-screen" aria-hidden="true">›</span></button> : row.label}
              {row.detail && <small>{row.detail}</small>}
              {row.seriesId && !row.denomination && <Link className="ins-table-link ins-screen" to={seriesLink(row.seriesId)}>Im Album öffnen</Link>}
              {!readOnly && row.seriesId && row.denomination && row.metrics.total > 0 && !row.metrics.owned && <Link className="ins-table-link ins-screen" to={newNotePath(row.seriesId, row.denomination)}>Schein hinzufügen</Link>}
            </th><td>{fmt(row.matched.copies)}</td><td>{row.metrics.total ? `${fmt(row.metrics.owned)} / ${fmt(row.metrics.total)}` : '–'}</td>
            {level < 3 && <td>{fmt(row.distinct)}</td>}<td>{row.matched.valued ? formatEur(row.matched.cents) : '–'}</td><td className="ins-screen"><OpenIcon label={row.label} open={() => open(row)}/></td>
          </tr>)}</tbody>
        </table>
      </div><div className="ins-line ins-table-foot"><span>{fmt(page * size + 1)}–{fmt(Math.min((page + 1) * size, available.length))} von {fmt(available.length)}</span><Pager page={page} pages={pages} change={setPage} label="Detailtabelle"/></div>
    </> : <p className="ins-muted">Keine Einträge auf dieser Ebene.</p>}
  </section>;
}

export function QualityResults({ kind, notes, groupIndex, openNote, close }: { kind: Quality; notes: readonly Note[]; groupIndex: ReadonlyMap<string, SeriesGroup>; openNote: OpenNote; close: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [saved, setPage] = useState(0);
  const size = 8, pages = Math.ceil(notes.length / size);
  const page = Math.max(0, Math.min(saved, pages - 1));
  useEffect(() => { heading.current?.focus({ preventScroll: true }); heading.current?.scrollIntoView({ block: 'start' }); }, [kind]);
  return <section className="ins-surface" aria-label="Unvollständige Einträge">
    <div className="ins-line"><h2 ref={heading} tabIndex={-1} className="ins-result-head">{fmt(notes.length)} {notes.length === 1 ? 'Schein' : 'Scheine'} {qualityLabels[kind]}</h2><button type="button" className="ins-button ins-screen" onClick={close}>Schließen</button></div>
    {notes.length ? <><table className="ins-results"><thead><tr><th scope="col">Exemplar</th><th scope="col">Serie</th></tr></thead><tbody>{notes.slice(page * size, (page + 1) * size).map(note => {
      const series = groupIndex.get(note.seriesId)?.series;
      return <tr key={note.id}><th scope="row"><button type="button" className="ins-text" aria-haspopup="dialog" onClick={() => openNote(note, notes)}>{noteLabel(note, series)} <span className="ins-screen" aria-hidden="true">↗</span></button></th><td>{series?.name ?? '–'}</td></tr>;
    })}</tbody></table><Pager page={page} pages={pages} change={setPage} label="Unvollständige Einträge"/></> : <p className="ins-muted">Für diesen Filter sind keine Einträge unvollständig.</p>}
  </section>;
}

