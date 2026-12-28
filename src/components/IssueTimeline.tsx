import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { catalogById, catalogNotePath } from '../lib/catalog';
import { issuesInYear, issuePeriods } from '../lib/issue-periods';
import { compareDecimals, formatDenomination } from '../lib/model';
import './CollectionTools.css';

const source = new Map([
  ['eur:first','https://www.ecb.europa.eu/euro/banknotes/current/html/index.de.html'],
  ['eur:europa','https://www.ecb.europa.eu/euro/banknotes/current/denominations/html/index.de.html'],
  ['de:bbk3','https://www.bundesbank.de/de/aufgaben/bargeld/dm-banknoten-und-muenzen/dm-banknoten-599482'],
]);
const displayDate = (value: string) => value.length === 4 ? value : value.split('-').reverse().join('.');
const minYear = 1990;
const maxYear = new Date().getFullYear();
export function IssueTimeline() {
  const [input, setInput] = useState('1995');
  const [onlyNew,setOnlyNew] = useState(false);
  const [country,setCountry] = useState('');
  const candidate = Number(input);
  const valid = /^\d{4}$/.test(input) && candidate >= minYear && candidate <= maxYear;
  const rows = useMemo(() => (valid ? issuesInYear(issuePeriods,candidate,onlyNew) : []).flatMap(issue => {
    const entry = catalogById(issue.entryId);
    return entry && (!country || country === entry.country) ? [{ issue,entry }] : [];
  }).sort((a,b) => a.issue.from.localeCompare(b.issue.from) || compareDecimals(a.issue.value,b.issue.value)), [valid,candidate,onlyNew,country]);
  return <section className="wk" aria-label="Ausgabe-Zeitleiste">
    <header className="wk-top"><div><Link to="/zeitmaschine" className="wk-back">‹ Zeitmaschine</Link><h1>Ausgabe-Zeitleiste</h1></div></header>
    <div className="panel wk-controls">
      <div className="wk-fields"><label>Jahr<input inputMode="numeric" value={input} maxLength={4} onChange={e => setInput(e.target.value)} /></label>
        <label>Ausgabegebiet<select value={country} onChange={e => setCountry(e.target.value)}><option value="">Alle belegten Gebiete</option>{[...new Set(issuePeriods.flatMap(row => { const c=catalogById(row.entryId)?.country; return c ? [c] : []; }))].map(c => <option key={c}>{c}</option>)}</select></label>
        <label>Ansicht<select value={onlyNew ? 'new' : 'legal'} onChange={e => setOnlyNew(e.target.value === 'new')}><option value="legal">Im Jahr gültig</option><option value="new">In diesem Jahr erstmals ausgegeben</option></select></label></div>
      <label className="wk-slider">Jahr auf der Zeitleiste <output>{valid ? input : '–'}</output><input type="range" min={minYear} max={maxYear} value={valid ? candidate : minYear} onChange={e => setInput(e.target.value)} /></label>
      <div className="wk-actions">{[1990,1995,2002,2013,2019,maxYear].filter((n,i,a) => a.indexOf(n) === i).map(year => <button className="btn secondary compact" key={year} type="button" aria-pressed={candidate === year} onClick={() => setInput(String(year))}>{year}</button>)}</div>
      <small>Belegter Ausschnitt: DM (BBK3) und beide Euro-Serien. „Gültig“ bedeutet nicht, dass ein Schein noch neu ausgegeben wurde. Druckjahre deiner Exemplare bleiben in der Zeitmaschine.</small>
      {!valid && <p role="alert" className="wk-error">Wähle ein Jahr zwischen {minYear} und {maxYear}.</p>}
    </div>
    {valid && <p role="status">{rows.length ? `${rows.length} belegte Nennwerte für ${input}` : `Keine passenden belegten Nennwerte für ${input}.`}</p>}
    <ol className="wk-list wk-periods">{rows.map(({ issue,entry }) => <li className="panel wk-row" key={`${issue.entryId}:${issue.value}`}><div className="wk-row-top">
      <time dateTime={issue.from}>{displayDate(issue.from)}</time><div className="wk-row-label"><strong>{formatDenomination(issue.value)} {entry.currency}</strong><small>{entry.country} · {entry.name}{issue.lastLegalYear ? ` · gültig bis Ende ${issue.lastLegalYear}` : ''}</small>{issue.note && <small>{issue.note}</small>}</div>
      <div className="wk-actions"><a className="btn quiet compact" href={source.get(entry.id) ?? entry.source} target="_blank" rel="noreferrer">Quelle ↗</a><Link className="btn secondary compact" to={catalogNotePath(entry,issue.value)}>Schein hinzufügen</Link></div>
    </div></li>)}</ol>
  </section>;
}
