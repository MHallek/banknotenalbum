import { formatDenomination } from '../lib/model';
import type { SeriesReference as Reference } from '../lib/model';

function safeSource(source: string) {
  try {
    const url = new URL(source);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined;
  } catch { return undefined; }
}
export function SeriesReference({ reference, baseline, children, restore }: {
  reference?: Reference; baseline?: string[]; children?: import('react').ReactNode; restore?: (values: string[]) => void;
}) {
  const source = reference?.kind === 'catalog' ? safeSource(reference.source) : undefined;
  const showBaseline = baseline?.length && (!reference || baseline.join(';') !== reference.values.join(';'));
  if (!reference && !showBaseline && !children) return null;
  return <details className="series-reference">
    <summary>{reference ? 'Nennwerte der Ausgabe' : children ? 'Nennwerte der Ausgabe hinterlegen' : 'Gesicherte Zielliste'}</summary>
    <div className="series-reference-body">
      {reference ? <>
        <div className="series-provenance">
          <span>{reference.kind === 'manual' ? 'Selbst erfasst · nicht geprüft' : reference.coverage === 'partial' ? 'Weltkatalog · Teilauswahl'
            : reference.coverage === 'overview' ? 'Weltkatalog · mehrere Ausgaben' : 'Weltkatalog'}</span>
          {source && <a href={source} target="_blank" rel="noopener noreferrer">Quelle ↗</a>}
        </div>
        <ul className="series-reference-values" aria-label="Nennwerte der Ausgabe">
          {reference.values.map(value => <li key={value}>{formatDenomination(value)}</li>)}
        </ul>
        {restore && <button type="button" className="btn quiet compact series-ref-restore" onClick={() => restore(reference.values)}>In den Entwurf übernehmen</button>}
      </> : <>
        {!children && <p>Die Nennwerte der Ausgabe sind nicht belegt.</p>}
        {children}
      </>}
      {showBaseline && baseline && (reference
        ? <details className="series-baseline"><summary>Frühestes gesichertes Sammelziel</summary><Baseline values={baseline} restore={restore} /></details>
        : <div className="series-baseline"><Baseline values={baseline} restore={restore} title /></div>)}
    </div>
  </details>;
}

function Baseline({ values, restore, title = false }: { values: string[]; restore?: (values: string[]) => void; title?: boolean }) {
  return <>
    <p>{title ? <><strong>Frühestes gesichertes Sammelziel</strong> · keine Ausgabeliste</> : 'Persönliche Zielliste · keine Ausgabeliste'}</p>
    <ul className="series-reference-values" aria-label="Frühestes gesichertes Sammelziel">
      {values.map(value => <li key={value}>{formatDenomination(value)}</li>)}
    </ul>
    {restore && <button type="button" className="btn quiet compact series-ref-restore" onClick={() => restore(values)}>Altes Ziel in den Entwurf übernehmen</button>}
  </>;
}
