import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { collectYears, decadeOf, pickedPair, printYear } from '../lib/chronology';
import { de, formatDenomination, labelKey } from '../lib/model';
import type { Note, Series, Side } from '../lib/model';
import { usePhotos } from '../lib/usePhotos';
import { ErrorMessage, Icon, PageTitle, PhotoImage } from './ui';
import './TimeMachine.css';

type Entry = Note & { series: Series };
type Period = 'all' | 'unknown' | number;
const labels = { front: 'Vorderseite', back: 'Rückseite' };
const caption = (entry: Entry) => `${formatDenomination(entry.denomination)} · ${entry.series.currency}`;
const dateCaption = (entry: Entry) => printYear(entry.year) ?? 'Jahr unbekannt';

function Comparator({ a, b }: { a: Entry; b: Entry }) {
  const first = usePhotos(a.id);
  const second = usePhotos(b.id);
  const [side, setSide] = useState<Side>('front');
  const [blend, setBlend] = useState(50);
  const imgA = first.photos?.[side];
  const imgB = second.photos?.[side];
  const hasPair = Boolean(imgA && imgB);
  return <div className="time-comparator">
    <div className="time-switch" aria-label="Banknotenseite" role="group">
      {(['front', 'back'] as const).map(item => <button key={item} type="button" className="time-chip" aria-pressed={item === side} onClick={() => setSide(item)}>{labels[item]}</button>)}
    </div>
    {hasPair ? <>
      <div className="time-stage" aria-label={`Überblendung · ${labels[side]}`}>
        <div className="time-layer" style={{ opacity: (100 - blend) / 100 }}><PhotoImage blob={imgA} alt={`A: ${caption(a)}, ${labels[side]}`} /></div>
        <div className="time-layer" style={{ opacity: blend / 100 }}><PhotoImage blob={imgB} alt={`B: ${caption(b)}, ${labels[side]}`} /></div>
      </div>
      <label className="time-range"><span>A</span><input type="range" min="0" max="100" value={blend} onChange={event => setBlend(Number(event.target.value))}
        aria-label="Überblendung von Schein A zu Schein B" aria-valuetext={`${100 - blend} Prozent A, ${blend} Prozent B`} /><span>B</span></label>
      <p className="time-subtle">Zieh den Regler von A nach B. Die Fotos sind eingepasst, nicht maßstabsgetreu.</p>
    </> : <div className="time-pair-grid">
      {([{ letter: 'A', asset: first, blob: imgA, entry: a }, { letter: 'B', asset: second, blob: imgB, entry: b }]).map(({ letter, asset, blob, entry }) =>
        <div className="time-no-pair" key={letter}>
          <div className="time-image-slot">{blob ? <PhotoImage blob={blob} alt={`${letter}: ${caption(entry)}, ${labels[side]}`} /> :
            asset.error ? <><ErrorMessage text={asset.error} /><button type="button" className="time-chip" onClick={asset.retry}>Erneut laden</button></> :
            <p role="status">{asset.photos === undefined ? 'Foto wird geladen …' : `Kein Foto der ${labels[side]}`}</p>}</div>
        </div>)}
    </div>}
  </div>;
}

export function TimeMachine({ notes, series }: { notes: Note[]; series: Series[] }) {
  const [country, setCountry] = useState('');
  const [period, setPeriod] = useState<Period>('all');
  const [pair, setPair] = useState<string[]>([]);
  const labHeading = useRef<HTMLHeadingElement>(null);
  const entries = useMemo(() => {
    const byId = new Map(series.map(row => [row.id, row]));
    return notes.flatMap(note => { const row = byId.get(note.seriesId); return row ? [{ ...note, series: row }] : []; });
  }, [notes, series]);
  const countries = [...new Map(entries.map(item => [labelKey(item.series.country), item.series.country])).entries()].sort(([, a], [, b]) => de.compare(a, b));
  const activeCountry = countries.some(([id]) => id === country) ? country : '';
  const filtered = activeCountry ? entries.filter(item => labelKey(item.series.country) === activeCountry) : entries;
  const periods = [...new Set(filtered.flatMap(item => { const decade = decadeOf(item.year); return decade === undefined ? [] : [decade]; }))].sort((a, b) => a - b);
  const hasUnknown = filtered.some(item => printYear(item.year) === undefined);
  const activePeriod = (typeof period === 'number' && !periods.includes(period)) || (period === 'unknown' && !hasUnknown) ? 'all' : period;
  const rows = collectYears(filtered.filter(item => activePeriod === 'all' || (activePeriod === 'unknown'
    ? printYear(item.year) === undefined : activePeriod === decadeOf(item.year))));
  const dated = filtered.length - filtered.filter(item => printYear(item.year) === undefined).length;
  const oldest = filtered.reduce((min, item) => Math.min(min, printYear(item.year) ?? Infinity), Infinity);
  const newest = filtered.reduce((max, item) => Math.max(max, printYear(item.year) ?? -Infinity), -Infinity);
  const validPair = pair.filter(id => entries.some(item => item.id === id));
  const picks = validPair.map(id => entries.find(item => item.id === id)!);
  const [a, b] = picks;
  function compareLink() { labHeading.current?.focus(); labHeading.current?.scrollIntoView({ block: 'start' }); }

  return <>
    <PageTitle kicker="AUSSTELLUNG NR. 01" title="Zeitmaschine" description="Reise durch die Druckjahre deiner Sammlung. Wähle zwei Scheine und lass auf dem Leuchttisch ein Design ins andere übergehen." />
    {!entries.length ? <section className="panel empty-state"><span className="empty-icon"><Icon name="album" size={30} /></span><h2>Deine Zeitreise beginnt hier</h2>
      <p>Trag deinen ersten Schein ein. Mit einem Druckjahr bekommt er einen Platz auf dem Zeitstrahl, mit einem Foto kannst du ihn später überblenden.</p>
      <Link className="btn primary" to="/neu">Schein hinzufügen</Link></section> : <div className="time-machine">
      <section className="time-hero" aria-label="Zeitraum der gefilterten Sammlung"><div><p className="time-eyebrow">DRUCKJAHRE IN DEINEM ALBUM</p>
        <p className="time-years">{dated ? oldest === newest ? oldest : `${oldest} — ${newest}` : 'Noch ohne Druckjahre'}</p>
        <p className="time-subtle">{dated} mit Druckjahr · {filtered.length - dated} ohne Druckjahr</p></div>
        <label className="time-country">Land / Ausgabegebiet<select value={activeCountry} onChange={event => { setCountry(event.target.value); setPeriod('all'); }}>
          <option value="">Alle Länder</option>{countries.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      </section>
      <section className="time-lab" aria-labelledby="time-lab-title">
        <div className="time-lab-heading"><div><p className="time-eyebrow">A/B · VERGLEICHSLABOR</p>
          <h2 id="time-lab-title" ref={labHeading} tabIndex={-1}>Design im Wandel</h2></div>
          {picks.length > 0 && <button className="time-chip" type="button" onClick={() => setPair([])}>Auswahl leeren</button>}</div>
        <div className="time-pair-grid">{([a, b] as const).map((item, i) => <div className="time-pick" key={i}>
          <span className="time-letter">{i === 0 ? 'A' : 'B'}</span>{item ? <div><Link to={`/schein/${encodeURIComponent(item.id)}`}>{caption(item)}</Link>
            <small>{dateCaption(item)} · {item.series.country} · {item.series.name}</small></div> : <span>Schein auf dem Zeitstrahl wählen</span>}
        </div>)}</div>
        {a && b && <Comparator key={`${a.id}/${b.id}`} a={a} b={b} />}
      </section>
      <section className="time-history" aria-labelledby="time-history-title"><h2 id="time-history-title">Zeitstrahl</h2>
        <div className="time-periods" role="group" aria-label="Druckzeitraum filtern">
          <button type="button" className="time-chip" aria-pressed={activePeriod === 'all'} onClick={() => setPeriod('all')}>Alle Jahre</button>
          {periods.map(item => <button type="button" key={item} className="time-chip" aria-pressed={activePeriod === item} onClick={() => setPeriod(item)}>{item === 0 ? '1–9' : `${item}er`}</button>)}
          {hasUnknown && <button type="button" className="time-chip" aria-pressed={activePeriod === 'unknown'} onClick={() => setPeriod('unknown')}>Ohne Druckjahr</button>}
        </div>
        <ol className="time-track">{rows.map(([year, group]) => <li key={year ?? 'unknown'} className="time-era"><h3>{year ?? 'Ohne Druckjahr'}</h3><ul className="time-notes">
          {group.map(item => {
            const index = validPair.indexOf(item.id);
            return <li key={item.id} className="time-note"><div><strong>{caption(item)}</strong><small>{item.series.country} · {item.series.name}{item.serial && ` · ${item.serial}`}</small></div>
              <button type="button" className="time-chip" aria-pressed={index >= 0} aria-label={`${caption(item)}, ${item.series.name}, ${dateCaption(item)} ${index >= 0 ? 'aus Vergleich entfernen' : 'vergleichen'}`}
                onClick={() => setPair(pickedPair(validPair, item.id))}>{index === 0 ? 'A gewählt' : index === 1 ? 'B gewählt' : 'Vergleichen'}</button></li>;
          })}
        </ul></li>)}</ol>
      </section>
      {picks.length > 0 && <div className="time-dock"><span role="status">{picks.length} / 2 gewählt</span>
        <button type="button" className="time-chip time-dock-btn" onClick={compareLink}>Zum Vergleich ↑</button></div>}
    </div>}
  </>;
}
