import { Link } from 'react-router-dom';
import { formatEur, sumMetrics } from '../lib/model';
import type { CountryGroup, Metrics } from '../lib/model';
import { albumPath, PageTitle, Progress, Summary } from './ui';

function Detail({ metrics, title }: { metrics: Metrics; title: string }) {
  return <div className="stat-detail">
    <Progress title={title} metrics={metrics} />
    <p className="muted text-sm">{metrics.copies} {metrics.copies === 1 ? 'Exemplar' : 'Exemplare'} · {metrics.valued ? formatEur(metrics.cents) + ' geschätzt' : 'kein EUR-Wert'}</p>
  </div>;
}
export function Statistics({ countries }: { countries: CountryGroup[] }) {
  return <>
    <PageTitle kicker="SAMMELFORTSCHRITT" title="Statistik" description="Der Fortschritt zählt je definiertem Nennwert höchstens einmal. Mehrfach vorhandene Scheine zählen beim Bestand und bei der Summe der eingetragenen EUR-Werte mit." />
    <Summary metrics={sumMetrics(countries)} />
    {!countries.length && <section className="panel empty-state"><h2>Deine Statistik ist noch leer</h2><p>Lege eine Serie an, um Nominale und Fortschritt zu sehen.</p><Link className="btn primary" to="/serie/neu">Neue Serie</Link></section>}
    <div className="stat-grid">{countries.map(country => <section className="panel stat-country" key={country.key}>
      <p className="eyebrow">Land</p><h2>{country.label}</h2><Detail metrics={country.metrics} title={country.label} />
      {country.currencies.map(currency => <section className="stat-currency" key={currency.key}>
        <p className="eyebrow">Währung / Epoche</p><h3>{currency.label}</h3><Detail metrics={currency.metrics} title={`${country.label} · ${currency.label}`} />
        <ul>{currency.series.map(group => <li className="stat-series" key={group.series.id}>
          <h4><Link to={albumPath(group.series.id)}>{group.series.name}</Link></h4>
          <Detail metrics={group.metrics} title={group.series.name} />
        </li>)}</ul>
      </section>)}
    </section>)}</div>
  </>;
}
