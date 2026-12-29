import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { summarizeCosts } from '../lib/collection-tools';
import { formatEur } from '../lib/model';
import type { Note, SeriesGroup } from '../lib/model';
import { fmt, noteLabel } from './StatisticsParts';
import type { OpenNote } from './StatisticsParts';

export function CollectionInsights({ notes, groupIndex, readOnly, offline, openNote }: { notes: readonly Note[]; groupIndex: ReadonlyMap<string, SeriesGroup>; readOnly: boolean; offline: boolean; openNote: OpenNote }) {
  const [mode, setMode] = useState<'value' | 'year'>('value');
  const money = useMemo(() => summarizeCosts(notes), [notes]);
  const ordered = useMemo(() => [...notes].filter(n => mode === 'value' ? n.eurCents !== undefined : n.year !== undefined)
    .sort((a, b) => mode === 'value' ? b.eurCents! - a.eurCents! : a.year! - b.year!).slice(0, 5), [mode, notes]);
  const largest = money.matchedCost > money.matchedValue ? money.matchedCost : money.matchedValue;
  const ratio = (amount: bigint) => largest > 0n ? Number(amount * 1000n / largest) / 10 : 0;
  return <details className="ins-surface ins-more"><summary>Weitere Auswertungen <small>Kostenvergleich und Toplisten</small></summary>
    <div className="ins-more-grid">
      <section aria-label="Kosten und Schätzwert"><h3>Kosten vs. Schätzwert</h3>
        <dl className="ins-micro"><div><dt>Kaufpreise gesamt</dt><dd>{money.bought ? formatEur(money.cost) : '–'}</dd><dd className="ins-muted">{fmt(money.bought)} von {fmt(notes.length)} erfasst</dd></div><div><dt>Schätzwerte gesamt</dt><dd>{money.valued ? formatEur(money.value) : '–'}</dd><dd className="ins-muted">{fmt(money.valued)} von {fmt(notes.length)} erfasst</dd></div></dl>
        {money.comparable ? <><p className="ins-muted">Vergleich für {fmt(money.comparable)} {money.comparable === 1 ? 'Exemplar' : 'Exemplare'} mit beiden Angaben.</p><ul className="ins-bars ins-cost-bars">{([['Kaufpreis', money.matchedCost], ['Schätzwert', money.matchedValue]] as const).map(([label, amount]) => <li className="ins-static-bar" key={label}><span>{label}</span><span className="ins-track" aria-hidden="true"><i style={{ width: `${ratio(amount)}%` }}/></span><strong>{formatEur(amount)}</strong></li>)}</ul><p>Geschätzte Differenz: <strong>{money.difference > 0n ? '+' : ''}{formatEur(money.difference)}</strong></p></> : <p className="ins-muted">Für einen Vergleich braucht mindestens ein Schein beide Angaben.</p>}
        {!readOnly && !offline && <Link className="ins-table-link ins-screen" to="/sammlung/ansichten">Kaufpreise ergänzen ↗</Link>}
      </section>
      <section aria-label="Toplisten für Exemplare"><h3>Toplisten</h3><div className="ins-segments ins-screen" role="group" aria-label="Topliste wählen">
        <button type="button" aria-pressed={mode === 'value'} onClick={() => setMode('value')}>Wertvollste</button><button type="button" aria-pressed={mode === 'year'} onClick={() => setMode('year')}>Älteste</button>
      </div><p className="ins-scale">{mode === 'value' ? 'Wertvollste Exemplare' : 'Älteste Druckjahre'}</p>
      {ordered.length ? <ol className="ins-ranked">{ordered.map(note => <li className="ins-line" key={note.id}>
        <button className="ins-text" type="button" aria-haspopup="dialog" onClick={() => openNote(note, ordered)}>{noteLabel(note, groupIndex.get(note.seriesId)?.series)} <span className="ins-screen" aria-hidden="true">↗</span></button><strong>{mode === 'value' ? formatEur(note.eurCents!) : note.year}</strong>
      </li>)}</ol> : <p className="ins-muted">Keine Angaben in dieser Auswahl.</p>}</section>
    </div>
  </details>;
}
