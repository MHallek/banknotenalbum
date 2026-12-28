import { useAlbumViewer } from '../lib/usePhotos';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { analytics, bucketLabel, distribution, emptyScope, nextGoals, nextScope, newNotePath, number, percent, selectedNotes, UNC_BUCKET, UNKNOWN } from '../lib/analytics';
import type { Bin, Bucket, DataRow, Facet, Facets, Scope } from '../lib/analytics';
import { compareDecimals, de, formatDenomination, formatEur } from '../lib/model';
import type { CountryGroup } from '../lib/model';
import { albumPath, Icon } from './ui';
import { CollectionInsights } from './CollectionInsights';
import './Statistics.css';

const fmt = (value: number) => number.format(value);
const facetNames = { decade: 'Druckjahr', condition: 'Zustand', value: 'EUR-Wert' };
const levelTitles = ['Ausgabegebiet', 'Währung / Epoche', 'Serie', 'Nennwert'];
const plural = ['Ausgabegebiete', 'Währungen / Epochen', 'Serien', 'Nennwerte'];
const timestamp = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
const tablePageSize = 8;

type Sort = 'label' | 'copies' | 'distinct' | 'target' | 'value';
type Order = { key: Sort; asc: boolean };
const defaultOrder: Order = { key: 'copies', asc: false };
function sortedRows(rows: DataRow[], { key, asc }: Order) {
  const val = (row: DataRow) => key === 'copies' ? row.matched.copies : key === 'distinct' ? row.distinct
    : key === 'target' ? (row.metrics.total ? row.metrics.owned / row.metrics.total : undefined)
    : key === 'value' ? (row.matched.valued ? row.matched.cents : undefined) : undefined;
  return [...rows].sort((a, b) => {
    const name = a.denomination && b.denomination ? compareDecimals(a.denomination, b.denomination) : de.compare(a.label, b.label);
    if (key === 'label') return asc ? name : -name;
    const x = val(a), y = val(b);
    if (x === undefined) return y === undefined ? name : 1;
    if (y === undefined) return -1;
    return x === y ? name : (x < y ? -1 : 1) * (asc ? 1 : -1);
  });
}
function Pager({ page, pages, change, label }: { page: number; pages: number; change: (value: number) => void; label: string }) {
  return pages > 1 ? <div className="ins-pager" role="group" aria-label={label}>
    <button className="btn secondary compact" type="button" disabled={page === 0} onClick={() => change(page - 1)} aria-label={`${label}: vorherige Seite`}>←</button>
    <span>{fmt(page + 1)} / {fmt(pages)}</span>
    <button className="btn secondary compact" type="button" disabled={page + 1 >= pages} onClick={() => change(page + 1)} aria-label={`${label}: nächste Seite`}>→</button>
  </div> : null;
}
function ChartPill({ bin, active, pick }: { bin: Bin; active?: Bucket; pick: (key: Bucket) => void }) {
  return <button className="ins-unknown" type="button" aria-pressed={active === bin.key} disabled={!bin.count && active !== bin.key} onClick={() => pick(bin.key)}>
    <span>{bin.label}</span><strong>{fmt(bin.count)}</strong>
  </button>;
}
function PrintChart({ bins, current, change, country }: { bins: Bin[]; current?: Bucket; change: (key: Bucket) => void; country: string }) {
  const viewer = useAlbumViewer();
  const dated = bins.filter(bin => bin.key !== UNKNOWN);
  const pages = Math.ceil(dated.length / 8);
  const [savedPage, setPage] = useState<number>();
  const page = Math.min(savedPage ?? Math.max(0, pages - 1), Math.max(0, pages - 1));
  const showing = dated.slice(page * 8, page * 8 + 8);
  const max = Math.max(1, ...dated.map(bin => bin.count));
  const ceiling = max <= 4 ? max : Math.ceil(max / 4) * 4;
  const unknown = bins.find(bin => bin.key === UNKNOWN);
  const timeParams = new URLSearchParams();
  if (country) timeParams.set('land', country);
  if (current !== undefined) timeParams.set('dekade', String(current));
  return <section className="panel ins-card ins-years" aria-labelledby="ins-year-title">
    <header className="ins-card-head"><div><p className="ins-kicker">ZEITLICHE VERTEILUNG</p><h2 id="ins-year-title">Druckjahre</h2></div><Link className="ins-text-link" to={`${viewer?.path ?? ""}/zeitmaschine${timeParams.size ? `?${timeParams}` : ''}`}>Zeitmaschine <span aria-hidden="true">↗</span></Link></header>
    {showing.length ? <><p className="ins-axis-caption">Exemplare</p><div className="ins-plot" aria-label="Anzahl der Exemplare nach Druckjahrzehnt" role="group">
      <div className="ins-y-scale" aria-hidden="true"><span>{fmt(ceiling)}</span><span>0</span></div>
      <div className="ins-bars" style={{ gridTemplateColumns: `repeat(${showing.length}, minmax(0, 1fr))` }}>
        {showing.map(bin => <button className="ins-col" type="button" key={bin.key} title={`${bin.label}: ${fmt(bin.count)} Exemplare`}
          aria-label={`${bin.label}: ${fmt(bin.count)} Exemplare`} aria-pressed={current === bin.key} onClick={() => change(bin.key)}>
          <span className="ins-col-track"><span className="ins-col-fill" style={{ height: `${(bin.count / ceiling) * 100}%` }}><span>{fmt(bin.count)}</span></span></span>
          <span className="ins-col-label" aria-hidden="true">{bin.key}</span>
        </button>)}
      </div>
    </div></> : <p className="ins-no-data">Keine bekannten Druckjahre in dieser Auswahl.</p>}
    <div className="ins-chart-foot">{unknown && <ChartPill bin={unknown} active={current} pick={change}/>}<Pager page={page} pages={pages} change={setPage} label="Druckjahrzehnte"/></div>
  </section>;
}
function HorizontalBins({ bins, current, change }: { bins: Bin[]; current?: Bucket; change: (key: Bucket) => void }) {
  const max = Math.max(1, ...bins.map(row => row.count));
  return <div className="ins-hbars">
    {bins.map(bin => <button className="ins-hbar" key={bin.key} type="button" aria-label={`${bin.label}: ${fmt(bin.count)} Exemplare`} aria-pressed={current === bin.key} disabled={!bin.count && current !== bin.key} onClick={() => change(bin.key)}>
      <span className="ins-hbar-label">{bin.label}</span><span className="ins-hbar-track" aria-hidden="true"><span style={{ width: `${bin.count / max * 100}%` }}/></span><strong>{fmt(bin.count)}</strong>
    </button>)}
  </div>;
}
function ConditionChart({ bins, current, change }: { bins: Bin[]; current?: Bucket; change: (key: Bucket) => void }) {
  const max = Math.max(1, ...bins.map(row => row.count));
  return <section className="panel ins-card" aria-labelledby="ins-condition-title">
    <header className="ins-card-head"><div><p className="ins-kicker">ERHALTUNG</p><h2 id="ins-condition-title">Zustand</h2></div></header>
    <div className="ins-conditions" role="group" aria-label="Exemplare je Zustandsnote">
      {bins.filter(bin => bin.key !== UNKNOWN && bin.key !== UNC_BUCKET).map(bin => <button className="ins-grade" type="button" key={bin.key} aria-label={`${bin.label}: ${fmt(bin.count)} Exemplare`} aria-pressed={current === bin.key} disabled={!bin.count && current !== bin.key} onClick={() => change(bin.key)}>
        <span>{bin.key}</span><strong>{fmt(bin.count)}</strong><span className="ins-grade-tick" style={{ width: `${bin.count / max * 100}%` }} aria-hidden="true"/>
      </button>)}
    </div>
    <div className="ins-chart-foot">{bins.filter(bin => bin.key === UNKNOWN || bin.key === UNC_BUCKET).map(bin => <ChartPill key={bin.key} bin={bin} active={current} pick={change}/>)}</div>
  </section>;
}
function Ranking({ rows, level, drill }: { rows: DataRow[]; level: number; drill: (key: string) => void }) {
  const [amount, setAmount] = useState<'copies' | 'value'>('copies');
  const ranked = sortedRows(rows, { key: amount, asc: false }).filter(row => amount === 'copies' ? row.matched.copies > 0 : row.matched.valued > 0);
  const score = (row: DataRow) => amount === 'copies' ? row.matched.copies : Number(row.matched.cents);
  const max = ranked.length ? score(ranked[0]) || 1 : 1;
  return <section className="panel ins-card ins-ranking" aria-labelledby="ins-rank-title">
    <header className="ins-card-head"><div><p className="ins-kicker">VERTEILUNG</p><h2 id="ins-rank-title">{plural[level]} im Vergleich</h2></div></header>
    <div className="ins-toggle" role="group" aria-label="Ranking-Kennzahl">
      <button type="button" aria-pressed={amount === 'copies'} onClick={() => setAmount('copies')}>Exemplare</button>
      <button type="button" aria-pressed={amount === 'value'} onClick={() => setAmount('value')}>EUR-Wert</button>
    </div>
    {ranked.length ? <ol className="ins-rank-list">{ranked.slice(0, 5).map((row, i) => {
      const value = amount === 'copies' ? fmt(row.matched.copies) : formatEur(row.matched.cents);
      const inner = <><span className="ins-rank-label"><span className="ins-rank-no" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span><span>{row.label}</span></span><strong>{value}</strong>
        <span className="ins-rank-track" aria-hidden="true"><span style={{ width: `${score(row) / max * 100}%` }}/></span></>;
      return <li key={row.key}>{level < 3 ? <button type="button" onClick={() => drill(row.key)} aria-label={`${row.label}: ${value}${amount === 'copies' ? ' Exemplare' : ''}, filtern`}>{inner}</button> : <div>{inner}</div>}</li>;
    })}</ol> : <p className="ins-no-data">{amount === 'value' ? 'Keine EUR-Werte in dieser Auswahl.' : 'Keine Exemplare in dieser Auswahl.'}</p>}
    {ranked.length > 5 && <p className="ins-secondary">Top 5 von {fmt(ranked.length)} · Alle Einträge stehen in der Tabelle.</p>}
  </section>;
}
function ProgressRing({ owned, total }: { owned: number; total: number }) {
  const coverage = percent(owned, total);
  return <div className="ins-ring" role="img" aria-label={total ? `${fmt(owned)} von ${fmt(total)} Zielplätzen belegt (${coverage} Prozent)` : 'Keine Soll-Nennwerte definiert'}>
    <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="50" className="ins-ring-track"/>
      {!!owned && <circle cx="60" cy="60" r="50" pathLength="100" strokeDasharray={`${owned / total * 100} 100`} className="ins-ring-fill" transform="rotate(-90 60 60)"/>}
    </svg><span aria-hidden="true"><strong>{coverage === undefined ? '–' : `${coverage} %`}</strong><small>belegt</small></span>
  </div>;
}
function RowsTable({ rows, level, drill, filtered }: { rows: DataRow[]; level: number; drill: (key: string) => void; filtered: boolean }) {
  const viewer = useAlbumViewer();
  const [order, setOrder] = useState<Order>(defaultOrder);
  const [savedPage, setPage] = useState(0);
  const available = sortedRows(rows, order);
  const pages = Math.ceil(available.length / tablePageSize);
  const page = Math.max(0, Math.min(savedPage, pages - 1));
  const headers: [Sort, string][] = [['label', levelTitles[level]], ['copies', 'Exemplare'], ...(level < 3 ? [['distinct', 'Nennwerte'] as [Sort, string]] : []), ['target', 'Sammelziel'], ['value', 'EUR-Wert']];
  return <section className="panel ins-card ins-table-card" aria-labelledby="ins-table-title">
    <header className="ins-card-head"><div><p className="ins-kicker">DETAILANSICHT · EBENE {level + 1} VON 4</p><h2 id="ins-table-title">{plural[level]} im Detail</h2>
      <p>{filtered ? 'Zeigt gefilterte Exemplare, aber den tatsächlichen Stand deiner Sammelziele.' : 'Tippe auf eine Spaltenüberschrift, um die Tabelle zu sortieren.'}</p></div></header>
    {available.length ? <>
      <div className="ins-table-scroll" tabIndex={0} role="region" aria-label={`Sortierbare Tabelle: ${plural[level]}`}>
        <table className="ins-table" aria-label={plural[level]}><thead><tr>{headers.map(([key, label]) => <th key={key} scope="col" aria-sort={order.key === key ? (order.asc ? 'ascending' : 'descending') : undefined}>
          <button type="button" onClick={() => { setOrder({ key, asc: order.key === key ? !order.asc : key === 'label' }); setPage(0); }}>{label}<span aria-hidden="true">{order.key === key ? order.asc ? '↑' : '↓' : '↕'}</span></button>
        </th>)}</tr></thead>
          <tbody>{available.slice(page * tablePageSize, page * tablePageSize + tablePageSize).map(row => <tr key={row.key}>
            <th scope="row">{level < 3 ? <button type="button" className="ins-text-link" onClick={() => drill(row.key)}>{row.label} <span aria-hidden="true">›</span></button> : row.label}
              {row.detail && <small>{row.detail}</small>}
              {!viewer && row.seriesId && (level === 2 || (row.metrics.total > 0 && row.metrics.owned === 0)) && <small><Link className="ins-text-link" to={row.denomination ? newNotePath(row.seriesId, row.denomination) : albumPath(row.seriesId)}>{row.denomination ? 'Schein hinzufügen' : 'Im Album öffnen'}</Link></small>}
            </th><td>{fmt(row.matched.copies)}</td>{level < 3 && <td>{fmt(row.distinct)}</td>}
            <td>{row.metrics.total ? <><span className="ins-table-count">{fmt(row.metrics.owned)} / {fmt(row.metrics.total)}</span><progress aria-label={`Sammelziel für ${row.label}`} value={row.metrics.owned} max={row.metrics.total}/></> : 'Kein Soll'}</td>
            <td>{row.matched.valued ? <>{formatEur(row.matched.cents)}<small>{fmt(row.matched.valued)} / {fmt(row.matched.copies)} bewertet</small></> : <span className="ins-secondary">Keine Angabe</span>}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="ins-table-footer"><span>{fmt(page * tablePageSize + 1)}–{fmt(Math.min((page + 1) * tablePageSize, available.length))} von {fmt(available.length)} Einträgen</span><Pager page={page} pages={pages} change={setPage} label="Detailtabelle"/></div>
    </> : <p className="ins-no-data">Keine Einträge auf dieser Ebene.</p>}
  </section>;
}

export function Statistics({ countries, loadedAt }: { countries: CountryGroup[]; loadedAt: number }) {
  const viewer = useAlbumViewer();
  const [rawScope, setScope] = useState<Scope>(emptyScope);
  const [facets, setFacets] = useState<Facets>({});
  const country = countries.find(item => item.key === rawScope.country);
  const currency = country?.currencies.find(item => item.key === rawScope.currency);
  const series = currency?.series.find(item => item.series.id === rawScope.series)?.series;
  const scope = useMemo<Scope>(() => ({ country: country?.key ?? '', currency: currency?.key ?? '', series: series?.id ?? '' }), [country, currency, series]);
  const data = useMemo(() => analytics(countries, scope, facets), [countries, scope, facets]);
  const years = useMemo(() => distribution(selectedNotes(data.notes, facets, 'decade'), 'decade'), [data.notes, facets]);
  const conditions = useMemo(() => distribution(selectedNotes(data.notes, facets, 'condition'), 'condition'), [data.notes, facets]);
  const values = useMemo(() => distribution(selectedNotes(data.notes, facets, 'value'), 'value'), [data.notes, facets]);
  const goals = useMemo(() => nextGoals(data.groups).slice(0, 3), [data.groups]);
  const tokens = (Object.entries(facets) as [Facet, Bucket | undefined][]).flatMap(([key, value]) => value === undefined ? [] : [{ key, value }]);
  const level = series ? 3 : currency ? 2 : country ? 1 : 0;
  const { matched, metrics } = data;
  const reset = () => { setScope(emptyScope); setFacets({}); };
  const drill = (key: string) => setScope(nextScope(scope, key));
  function pick(kind: Facet, value: Bucket) { setFacets(state => ({ ...state, [kind]: state[kind] === value ? undefined : value })); }
  return <div className="ins-page">
    <div className="ins-hero compact-tools">
      <div className="ins-stamp"><span>Datenstand · Supabase</span><time dateTime={new Date(loadedAt).toISOString()}>{timestamp.format(loadedAt)} Uhr</time></div></div>
    {!countries.length ? <section className="panel empty-state"><h2>Dein Album ist noch leer</h2><p>{viewer ? 'Für diese Sammlung gibt es noch keine Auswertung.' : 'Sobald du Scheine sammelst oder Soll-Nennwerte festlegst, siehst du hier die Auswertung.'}</p>{!viewer && <><Link className="btn primary" to="/neu">Schein hinzufügen</Link><Link className="btn secondary" to="/serie/neu">Sammelziel anlegen</Link></>}</section> : <>
      <section className="panel ins-filter" aria-label="Statistik filtern">
        <div className="ins-selects">
          <label><span>Ausgabegebiet</span><select value={scope.country} onChange={event => setScope({ ...emptyScope, country: event.target.value })}><option value="">Alle Gebiete</option>{countries.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>
          <label><span>Währung / Epoche</span><select disabled={!country} value={scope.currency} onChange={event => setScope({ ...scope, currency: event.target.value, series: '' })}><option value="">{country ? 'Alle Währungen / Epochen' : 'Gebiet wählen'}</option>{country?.currencies.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>
          <label><span>Serie</span><select disabled={!currency} value={scope.series} onChange={event => setScope({ ...scope, series: event.target.value })}><option value="">{currency ? 'Alle Serien' : 'Währung wählen'}</option>{currency?.series.map(item => <option key={item.series.id} value={item.series.id}>{item.series.name}</option>)}</select></label>
          <button type="button" className="btn secondary" disabled={!level && !tokens.length} onClick={reset}>Zurücksetzen</button>
        </div>
        <div className="ins-filter-foot"><p role="status"><strong>{fmt(matched.copies)}</strong> von {fmt(metrics.copies)} Exemplaren im gewählten Bereich</p>
          <div className="ins-tokens">{tokens.map(({ key, value }) => <button type="button" className="ins-token" key={key} onClick={() => pick(key, value)} aria-label={`Filter ${facetNames[key]}: ${bucketLabel(key, value)} entfernen`}>{bucketLabel(key, value)} <span aria-hidden="true">×</span></button>)}</div>
        </div>
      </section>
      <dl className="ins-kpis" aria-label="Kennzahlen">
        <div><dt>Exemplare</dt><dd>{fmt(matched.copies)}</dd><dd className="ins-kpi-note">{fmt(data.distinct)} Nennwerte (je Serie gezählt) · {fmt(matched.copies - data.distinct)} zusätzliche Exemplare</dd></div>
        <div><dt>Serien mit Exemplaren</dt><dd>{fmt(data.seriesWithCopies)}</dd><dd className="ins-kpi-note">Von {fmt(data.groups.length)} Serien im gewählten Bereich</dd></div>
        <div><dt>Sammelziel</dt><dd>{metrics.total ? `${percent(metrics.owned, metrics.total)} %` : 'Kein Soll'}</dd><dd className="ins-kpi-note">{metrics.total ? `${fmt(metrics.owned)} von ${fmt(metrics.total)} Zielplätzen belegt` : 'Noch keine Soll-Nennwerte hinterlegt'}</dd></div>
        <div><dt>Eingetragener EUR-Wert</dt><dd>{matched.valued ? formatEur(matched.cents) : 'Keine Angabe'}</dd><dd className="ins-kpi-note">{fmt(matched.valued)} von {fmt(matched.copies)} Exemplaren bewertet · manuelle Angaben</dd></div>
      </dl>
      {!!tokens.length && !matched.copies && <p className="panel ins-no-results">Keine Exemplare passen zu allen Filtern. Entferne einen Filter, um mehr zu sehen.</p>}
      <div className="ins-feature-grid"><PrintChart key={JSON.stringify(scope)} bins={years} current={facets.decade} change={value => pick('decade', value)} country={scope.country}/>
        <Ranking rows={data.rows} level={level} drill={drill}/></div>
      <div className="ins-detail-grid"><ConditionChart bins={conditions} current={facets.condition} change={value => pick('condition', value)}/>
        <section className="panel ins-card" aria-labelledby="ins-value-title"><header className="ins-card-head"><div><p className="ins-kicker">MANUELLE BEWERTUNG</p><h2 id="ins-value-title">Wertverteilung</h2></div></header>
          <HorizontalBins bins={values} current={facets.value} change={value => pick('value', value)}/></section></div>
      <CollectionInsights notes={selectedNotes(data.notes,facets)} groups={data.groups} />
      <section className="panel ins-card ins-goals" aria-labelledby="ins-goals-title">
        <div className="ins-goals-overview"><header className="ins-card-head"><div><p className="ins-kicker">SOLL & IST</p><h2 id="ins-goals-title">Sammelziele</h2><p>{data.targets ? `${fmt(data.complete)} von ${fmt(data.targets)} Serien mit Soll-Nennwerten komplett` : 'Noch keine Serien mit Soll-Nennwerten'}</p></div></header><ProgressRing owned={metrics.owned} total={metrics.total}/>
          <p className="ins-secondary">{metrics.total ? `${fmt(metrics.owned)} vorhanden · ${fmt(metrics.total - metrics.owned)} fehlen` : 'Lege Soll-Nennwerte in einer Serie fest.'} Exemplarfilter verändern diesen Fortschritt nicht.</p>
        </div>
        <div className="ins-goals-next"><h3>Fast komplett</h3><p>Begonnene Serien mit den wenigsten fehlenden Nennwerten.</p>
          {goals.length ? <ol>{goals.map(({ group, missing }) => <li key={group.series.id}>
            <div><Link className="ins-text-link" to={viewer ? `${viewer.path}/${albumPath(group.series.id).slice(1)}` : albumPath(group.series.id)}>{group.series.name}</Link><small>{group.series.country} · {group.series.currency}</small></div>
            <div className="ins-goal-links">{missing.slice(0, 3).map(value => viewer ? <span key={value}>{formatDenomination(value)}</span> : <Link key={value} to={newNotePath(group.series.id, value)} aria-label={`${formatDenomination(value)} zu ${group.series.name} hinzufügen`}>+ {formatDenomination(value)}</Link>)}{missing.length > 3 && <Link to={viewer ? `${viewer.path}/${albumPath(group.series.id).slice(1)}` : albumPath(group.series.id)}>Weitere ({fmt(missing.length - 3)})</Link>}</div>
          </li>)}</ol> : <p className="ins-no-data">Keine begonnenen, offenen Sammelziele in diesem Bereich.</p>}
        </div>
      </section>
      <RowsTable key={JSON.stringify(scope)} rows={data.rows} level={level} drill={drill} filtered={!!tokens.length}/>
      <p className="ins-secondary ins-definition">Jeder definierte Nennwert zählt pro Serie einmal zum Sammelziel. Mehrere Exemplare zählen einzeln zum Bestand und zur EUR-Summe. Die Diagramme berücksichtigen die übrigen aktiven Filter, damit du die Auswahl im selben Diagramm wechseln kannst.</p>
    </>}
  </div>;
}
