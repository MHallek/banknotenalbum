import { prepareNoteSearch } from '../lib/banknote-search';
import { useId, useMemo, useState } from 'react';
import { formatDenomination, labelKey } from '../lib/model';
import type { Note, Series, SeriesIdentity } from '../lib/model';
import { isUnassigned, MOVE_LIMIT, noteChoices } from '../lib/series-assignment';

type Props = {
  notes: readonly Note[]; series: readonly Series[]; scope: SeriesIdentity; selected: ReadonlyMap<string, string>;
  toggle: (note: Note, from: Series) => void; clear: () => void;
};

export function SeriesNotePicker({ notes, series, scope, selected, toggle, clear }: Props) {
  const id = useId();
  const [onlyUnassigned, setOnlyUnassigned] = useState(false);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(30);
  const candidates = useMemo(() => noteChoices(series, notes, scope, onlyUnassigned, ''), [series, notes, scope, onlyUnassigned]);
  const findInChoices = useMemo(() => prepareNoteSearch(candidates.map(({ note, from }) => ({ note, series: from }))), [candidates]);
  const choices = useMemo(() => {
    if (!query.trim()) return candidates;
    const hits = findInChoices(query);
    return candidates.filter(({ note }) => hits.has(note.id));
  }, [candidates, findInChoices, query]);
  const country = labelKey(scope.country), currency = labelKey(scope.currency);
  return <details className="series-note-picker">
    <summary><span>Vorhandene Scheine zuordnen</span><small>{selected.size ? `${selected.size} ausgewählt` : 'Optional'}</small></summary>
    <div className="series-note-body">
      {notes.length ? <>
        <p className="muted text-sm">Es werden nur passende Länder und Währungen angezeigt. Bereits zugeordnete Scheine werden beim Speichern in die neue Serie verschoben.</p>
        <div className="series-note-tools">
          <label className="series-note-search" htmlFor={id}><span className="sr-only">Scheine suchen</span><input id={id} type="search" value={query} maxLength={120} placeholder="Nennwert, Land oder Seriennummer …" onChange={event => { setQuery(event.target.value); setLimit(30); }} /></label>
          <label className="series-note-filter"><input type="checkbox" checked={onlyUnassigned} onChange={event => { setOnlyUnassigned(event.target.checked); setLimit(30); }} /> Nur ohne Serie</label>
        </div>
        <div className="series-note-count"><span role="status">{choices.length} Treffer{selected.size > 0 ? ` · ${selected.size} ausgewählt` : ''}</span>
          {selected.size > 0 && <button className="btn quiet compact" type="button" onClick={clear}>Auswahl aufheben</button>}
        </div>
        {choices.length > 0 ? <ul className="series-note-list">
          {choices.slice(0, limit).map(({ note, from }) => <li key={note.id}>
            <label className="series-note-row">
              <input type="checkbox" checked={selected.has(note.id)} disabled={selected.size >= MOVE_LIMIT && !selected.has(note.id)} onChange={() => toggle(note, from)} />
              <span><strong>{formatDenomination(note.denomination)} {from.currency}</strong>
                <small>{[from.country, isUnassigned(from) ? 'Ohne Serie' : `Aktuell: ${from.name}`, note.year, note.serial ? `Nr. ${note.serial}` : undefined, note.frontMotif || note.backMotif].filter(Boolean).join(' · ')}</small>
              </span>
            </label>
          </li>)}
        </ul> : <p className="muted text-sm">{onlyUnassigned ? 'Keine passenden Scheine ohne Serie.' : 'Keine passenden Scheine gefunden.'}{(country || currency) && ' Prüfe Land, Währung oder den Suchfilter.'}</p>}
        {choices.length > limit && <button className="btn secondary compact" type="button" onClick={() => setLimit(value => value + 30)}>Weitere Scheine anzeigen</button>}
      </> : <p className="muted text-sm">Du hast noch keine Scheine im Album. Du kannst die Serie trotzdem anlegen.</p>}
    </div>
  </details>;
}
