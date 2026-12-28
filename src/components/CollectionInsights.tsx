import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { summarizeCosts } from '../lib/collection-tools';
import { formatDenomination, formatEur } from '../lib/model';
import type { Note, SeriesGroup } from '../lib/model';
import { albumPath } from './ui';
import './CollectionTools.css';

const displays = { value:'Wertvollste', year:'Älteste Druckjahre', gaps:'Größte Lücken' } as const;
export function CollectionInsights({ notes, groups }: { notes: readonly Note[]; groups: readonly SeriesGroup[] }) {
  const [mode,setMode] = useState<keyof typeof displays>('value');
  const money = useMemo(() => summarizeCosts(notes), [notes]);
  const ordered = useMemo(() => mode === 'gaps' ? [] : [...notes].filter(n => mode === 'value' ? n.eurCents !== undefined : n.year !== undefined)
    .sort((a,b) => mode === 'value' ? b.eurCents! - a.eurCents! : a.year! - b.year!).slice(0,5), [mode,notes]);
  const gaps = useMemo(() => groups.filter(g => g.metrics.total > g.metrics.owned)
    .sort((a,b) => (b.metrics.total - b.metrics.owned) - (a.metrics.total - a.metrics.owned)).slice(0,5), [groups]);
  const byId = useMemo(() => new Map(groups.map(g => [g.series.id,g.series])), [groups]);
  const largest = money.matchedCost > money.matchedValue ? money.matchedCost : money.matchedValue;
  const ratio = (amount: bigint) => largest > 0n ? Number(amount * 1000n / largest) / 10 : 0;
  return <div className="ins-detail-grid">
    <section className="panel ins-card wk-insights" aria-labelledby="wk-cost">
      <header className="ins-card-head"><div><p className="ins-kicker">MANUELLE ANGABEN</p><h2 id="wk-cost">Kosten vs. Schätzwert</h2></div></header>
      <dl className="wk-cost-kpis">
        <div><dt>Kaufpreise gesamt</dt><dd>{money.bought ? formatEur(money.cost) : '–'}</dd><small>{money.bought} von {notes.length} erfasst</small></div>
        <div><dt>Schätzwerte gesamt</dt><dd>{money.valued ? formatEur(money.value) : '–'}</dd><small>{money.valued} von {notes.length} erfasst</small></div>
      </dl>
      {money.comparable ? <div className="wk-bars">
        <small>Vergleich für {money.comparable} {money.comparable === 1 ? 'Exemplar' : 'Exemplare'} mit beiden Angaben</small>
        <div><span>Kaufpreis</span><strong>{formatEur(money.matchedCost)}</strong><i aria-hidden="true" style={{ width:`${ratio(money.matchedCost)}%` }}/></div>
        <div><span>Schätzwert</span><strong>{formatEur(money.matchedValue)}</strong><i aria-hidden="true" style={{ width:`${ratio(money.matchedValue)}%` }}/></div>
        <p><strong>Geschätzte Differenz: {money.difference > 0n ? '+' : ''}{formatEur(money.difference)}</strong></p>
      </div> : <p className="ins-secondary">Für einen Vergleich braucht mindestens ein Schein einen Kaufpreis und einen Schätzwert.</p>}
      <Link to="/sammlung/ansichten" className="ins-text-link">Kaufpreise ergänzen ↗</Link>
    </section>
    <section className="panel ins-card wk-insights" aria-labelledby="wk-ranking">
      <header className="ins-card-head"><div><p className="ins-kicker">IM DETAIL</p><h2 id="wk-ranking">Toplisten</h2></div></header>
      <div className="ins-toggle wk-actions" role="group" aria-label="Rangliste wählen">{(Object.keys(displays) as (keyof typeof displays)[]).map(k => <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)}>{displays[k]}</button>)}</div>
      {mode === 'gaps' ? (gaps.length ? <ol className="wk-rank">{gaps.map(g => <li key={g.series.id}><Link className="ins-text-link" to={albumPath(g.series.id)}>{g.series.name}<small>{g.series.country} · {g.metrics.owned} von {g.metrics.total}</small></Link><strong>{g.metrics.total-g.metrics.owned} fehlen</strong></li>)}</ol> : <p className="ins-secondary">Keine offenen Sammelziele in diesem Bereich.</p>)
        : ordered.length ? <ol className="wk-rank">{ordered.map(n => { const s=byId.get(n.seriesId); return <li key={n.id}><Link className="ins-text-link" to={`/schein/${encodeURIComponent(n.id)}`}>{formatDenomination(n.denomination)} {s?.currency}<small>{s?.country} · {s?.name}</small></Link><strong>{mode === 'value' ? formatEur(n.eurCents!) : n.year}</strong></li>; })}</ol>
        : <p className="ins-secondary">In dieser Auswahl fehlen die passenden Angaben.</p>}
      {mode === 'gaps' && <small>Exemplarfilter ändern dein Sammelziel nicht.</small>}
    </section>
  </div>;
}
