import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { catalogById, referenceForSeries } from '../lib/catalog';
import { filterMarketRows, marketRows, marketStatus } from '../lib/market';
import { formatDenomination } from '../lib/model';
import type { Note, Series } from '../lib/model';
import { albumPath, BackLink, Icon } from './ui';

const PAGE = 24;
export function MarketCheck({ series, notes }: { series: Series[]; notes: Note[] }) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const rows = useMemo(() => marketRows(series, notes, row => {
    const reference = referenceForSeries(row);
    const entry = reference?.kind === 'catalog' ? catalogById(reference.catalogId) : undefined;
    return { values: reference?.values ?? [], search: entry && [entry.country, entry.code, entry.name, ...(entry.aliases ?? [])].join(' ') };
  }), [series, notes]);
  const matches = useMemo(() => filterMarketRows(rows, query), [rows, query]);
  const active = Boolean(query.trim());
  return <div className="market-check">
    <div className="market-heading"><BackLink /><h2>Flohmarkt-Check</h2></div>
    <label className="search-field market-search">
      <Icon name="search" /><span className="sr-only">Nennwert, Währung oder Serie suchen</span>
      <input type="search" value={query} autoComplete="off" maxLength={120} placeholder="z. B. 20 Euro oder 10 DM"
        onChange={event => { setQuery(event.currentTarget.value); setLimit(PAGE); }} />
    </label>
    <div className="market-list-heading">
      <h3>{active ? 'Passende Einträge' : 'Deine Suchliste'}</h3>
      <span role="status">{matches.length} {active ? 'Treffer' : 'offen'}</span>
    </div>
    {matches.length ? <>
      <ul className="panel market-list" aria-label={active ? 'Passende Einträge' : 'Fehlende Nennwerte'}>
        {matches.slice(0, limit).map(row => {
          const missing = row.inGoal && row.copies === 0;
          const href = missing ? `/neu?${new URLSearchParams({ serie: row.series.id, nennwert: row.value })}` : albumPath(row.series.id);
          const status = marketStatus(row.inGoal, row.copies, row.series.expected.length > 0);
          return <li key={JSON.stringify([row.series.id, row.value])}>
            <Link className="market-row" to={href} aria-label={`${formatDenomination(row.value)} ${row.series.currency} · ${row.series.name} · ${row.series.country} · ${status} – ${missing ? 'Schein eintragen' : 'Serie im Album öffnen'}`}>
              <span className="market-id"><strong>{formatDenomination(row.value)} <small>{row.series.currency}</small></strong>
                <span>{row.series.country} · {row.series.name}</span></span>
              <span className="market-result"><span className={missing ? 'market-is-missing' : row.copies ? 'market-is-owned' : ''}>{status}</span>
                {!active && row.remaining === 1 && row.filled > 0 && <small>Letzter offener Nennwert</small>}
                {active && row.copies > 0 && !row.inGoal && row.series.expected.length > 0 && <small>Außerhalb des Sammelziels</small>}
              </span>
              <span className="market-arrow" aria-hidden="true">{missing ? '+' : '›'}</span>
            </Link>
          </li>;
        })}
      </ul>
      {matches.length > limit && <button type="button" className="btn secondary market-more" onClick={() => setLimit(value => value + PAGE)}>Weitere anzeigen</button>}
    </> : <div className="panel market-empty">
      <p>{active ? 'Kein Treffer in deinen Serien. Versuch es mit einem anderen Begriff.' : 'Hier erscheinen Nennwerte, die dir für deine Sammelziele noch fehlen.'}</p>
      <Link className="btn quiet compact" to="/katalog">Im Weltkatalog nachschlagen</Link>
    </div>}
  </div>;
}
