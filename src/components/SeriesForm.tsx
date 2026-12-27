import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { deleteSeries, errorText, saveSeries } from '../lib/db';
import { referenceForSeries } from '../lib/catalog';
import { parseSlots } from '../lib/model';
import type { LiveSeries, Note, Series, SeriesIdentity } from '../lib/model';
import { matchesSeriesScope, MOVE_LIMIT } from '../lib/series-assignment';
import { SeriesNotePicker } from './SeriesNotePicker';
import { albumPath, BackLink, ErrorMessage, Field, IdentityFields } from './ui';
import { SeriesReference } from './SeriesReference';

const dropdownText = (values: string[]) => values.map(value => value.replace('.', ',')).join('; ');
export function SeriesForm({ series, existing, suggested, owned, copies = 0, notes }: {
  series: Series[]; existing?: LiveSeries; suggested?: string[]; owned?: ReadonlySet<string>; copies?: number; notes?: readonly Note[];
}) {
  const empty = { country: '', currency: '', name: '' };
  const [identity, setIdentity] = useState<SeriesIdentity>(() => existing ?? empty);
  const [selected, setSelected] = useState<Map<string, string>>(() => new Map());
  const [slots, setSlots] = useState(() => dropdownText(suggested ?? existing?.expected ?? []));
  const [manual, setManual] = useState('');
  const [token, setToken] = useState(existing?.edit_token);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const reference = referenceForSeries(existing ?? identity);
  const baseline = existing?.archive?.baseline ?? existing?.expected;
  const stale = existing && existing.edit_token !== token;
  let goal: string[] | undefined;
  try { goal = parseSlots(slots); } catch { /* Detaillierte Eingabeprüfung beim Speichern. */ }
  const selectedNotes = notes?.filter(note => selected.has(note.id)) ?? [];
  const byId = new Map(series.map(row => [row.id, row]));
  const selectionStale = selectedNotes.length !== selected.size || selectedNotes.some(note => {
    const from = byId.get(note.seriesId);
    return !from || selected.get(note.id) !== note.seriesId || !matchesSeriesScope(from, identity);
  });
  const prospective = owned ?? new Set(selectedNotes.map(note => note.denomination));
  const filled = goal?.filter(value => prospective.has(value)).length ?? 0;
  const hidden = owned ? [...owned].filter(value => goal && !goal.includes(value)).length : 0;

  function toggle(note: Note, from: Series) {
    if (selected.has(note.id)) {
      setSelected(current => { const next = new Map(current); next.delete(note.id); return next; });
    } else if (selected.size < MOVE_LIMIT) {
      setIdentity(current => ({ ...current, country: current.country.trim() ? current.country : from.country,
        currency: current.currency.trim() ? current.currency : from.currency }));
      setSelected(current => new Map(current).set(note.id, from.id));
    }
    setError('');
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || stale || selectionStale) return;
    setBusy(true); setError('');
    try {
      const manualValues = reference ? [] : parseSlots(manual);
      if (!reference && manual.trim() && !manualValues.length) throw new Error('Gib für die Nennwerte der Ausgabe mindestens einen gültigen Wert ein.');
      const savedReference = reference ?? (manualValues.length ? { kind: 'manual' as const, values: manualValues } : undefined);
      const target = existing && token ? { id: existing.id, token } : undefined;
      if (existing && !target) throw new Error('Das Serienarchiv ist noch nicht eingerichtet.');
      const moves = [...selected].map(([noteId, fromId]) => ({ noteId, fromId }));
      navigate(albumPath(await saveSeries(identity, parseSlots(slots), target, savedReference, moves)), { replace: true });
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!existing || stale || !window.confirm('Diese leere Serie mit Sammelziel und archivierter Nennwertliste löschen?')) return;
    setBusy(true); setError('');
    try { await deleteSeries(existing.id); navigate('/', { replace: true }); }
    catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  function startOver() {
    if (!existing || !window.confirm('Entwurf verwerfen und den gespeicherten Stand laden?')) return;
    setIdentity(existing); setSlots(dropdownText(existing.expected)); setManual(''); setToken(existing.edit_token); setError('');
  }
  return <div className="series-workbench">
    <BackLink id={existing?.id} />
    <form className="form-stack" onSubmit={submit}>
      {(!existing) && <fieldset disabled={busy} className="panel form-panel series-edit-panel">
        <legend>Neue Serie</legend>
        <div className="fields-grid"><IdentityFields value={identity} change={setIdentity} series={series} prefix="series" /></div>
      </fieldset>}
      {!existing && notes && <fieldset disabled={busy} className="series-picker-host">
        <SeriesNotePicker notes={notes} series={series} scope={identity} selected={selected} toggle={toggle}
          clear={() => { setSelected(new Map()); setError(''); }} />
      </fieldset>}
      {selectionStale && <div className="inline-message series-conflict" role="alert"><span>Die Auswahl passt nicht mehr zu Land und Währung oder ein Schein wurde geändert.</span>
        <button className="btn secondary compact" type="button" disabled={busy} onClick={() => setSelected(new Map())}>Auswahl zurücksetzen</button>
      </div>}
      <fieldset disabled={busy} className="panel form-panel series-edit-panel">
        <legend>Mein Sammelziel</legend>
        <Field label="Nennwerte, die ich sammeln möchte" hint="Mit Semikolon trennen. Leer lassen, wenn du kein Ziel setzen willst.">
          <textarea value={slots} onChange={event => setSlots(event.target.value)} rows={2} maxLength={7000} placeholder="5; 10; 20; 50" />
        </Field>
        {goal && <p className="goal-preview" aria-live="polite">
          <strong>{goal.length ? `${filled} / ${goal.length} im Ziel vorhanden` : 'Kein Sammelziel'}</strong>
          {hidden > 0 && <span>{hidden} {hidden === 1 ? 'Nennwert bleibt im Album und zählt nicht mit.' : 'Nennwerte bleiben im Album und zählen nicht mit.'}</span>}
        </p>}
        <SeriesReference reference={reference} baseline={baseline} restore={values => setSlots(dropdownText(values))}>
          {!reference && <Field label="Nennwerte der Ausgabe (selbst erfasst)" hint="Nur eintragen, wenn du die Ausgabeliste kennst. Sie wird getrennt vom Sammelziel abgelegt.">
            <textarea value={manual} onChange={event => setManual(event.target.value)} rows={2} maxLength={7000} placeholder="2; 5; 10; 20; 50; 100; 500" />
          </Field>}
        </SeriesReference>
      </fieldset>
      {existing && <fieldset disabled={busy} className="panel form-panel series-edit-panel">
        <legend>Seriendaten</legend>
        <div className="fields-grid"><IdentityFields value={identity} change={setIdentity} series={series} prefix="series" /></div>
      </fieldset>}
      <ErrorMessage text={error} />
      {stale && <div className="inline-message series-conflict"><span>Die Serie wurde in der Zwischenzeit geändert.</span>
        <button type="button" className="btn secondary compact" onClick={startOver}>Gespeicherten Stand laden</button>
      </div>}
      <div className="form-actions series-actions">
        <button type="submit" className="btn primary" disabled={busy || Boolean(stale) || selectionStale}>{busy ? 'Wird gespeichert …' : selected.size ? 'Serie speichern & Scheine zuordnen' : 'Serie speichern'}</button>
        <Link to={albumPath(existing?.id)} className="btn secondary">Abbrechen</Link>
        {existing && copies === 0 && <button type="button" className="btn danger" onClick={() => void remove()} disabled={busy || Boolean(stale)}>Serie löschen</button>}
      </div>
    </form>
  </div>;
}
