import { useState } from 'react';
import type { FormEvent } from 'react';
import { moneyBound, tagsInput } from '../lib/collection-tools';
import { errorText, workshopAction } from '../lib/db';
import type { Note } from '../lib/model';
import { ErrorMessage, Field } from './ui';
import './NoteDetails.css';

function fields(note: Note) {
  return { tags: (note.tags ?? []).join('; '), price: note.purchaseCents === undefined ? '' : (note.purchaseCents / 100).toFixed(2).replace('.', ','),
    location: note.location ?? '', lent: note.lentTo ?? '', insurance: note.insurance ?? '', grade: note.grade ?? '', favorite: Boolean(note.favorite) };
}
export function NoteDetails({ note, revision }: { note: Note; revision: number }) {
  const [draft, setDraft] = useState(() => fields(note));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const price = moneyBound(draft.price);
  const invalid = Boolean(draft.price.trim()) && price === undefined;
  const dirty = JSON.stringify(draft) !== JSON.stringify(fields(note));
  function change<K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) {
    setDraft(previous => ({ ...previous, [key]: value })); setNotice(''); setError('');
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || invalid || !dirty) return;
    setNotice(''); setError(''); setBusy(true);
    try {
      await workshopAction('details', [note.id], revision, undefined, {
        tags: tagsInput(draft.tags), favorite: draft.favorite, purchaseCents: price ?? null, location: draft.location.trim() || null,
        lentTo: draft.lent.trim() || null, insurance: draft.insurance.trim() || null, grade: draft.grade || null,
      });
      setNotice('Sammlerdetails gespeichert.');
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  return <details className="panel content-panel note-details"><summary>Tags, Kaufpreis &amp; Aufbewahrung</summary>
    <form onSubmit={event => void save(event)} data-app-update-block={busy || dirty ? true : undefined}>
      <fieldset className="fields-grid" disabled={busy}>
        <Field label="Tags"><input maxLength={1024} placeholder="Urlaub; Tausch" value={draft.tags} onChange={e => change('tags', e.target.value)} /></Field>
        <Field label="Kaufpreis (EUR)"><input inputMode="decimal" maxLength={12} value={draft.price} onChange={e => change('price', e.target.value)} aria-invalid={invalid} /></Field>
        <Field label="Erhaltungsgrad"><select value={draft.grade} onChange={e => change('grade', e.target.value)}><option value="">Nicht angegeben</option><option value="UNC">UNC · unzirkuliert</option></select></Field>
        <Field label="Aufbewahrung"><input maxLength={160} value={draft.location} onChange={e => change('location', e.target.value)} /></Field>
        <Field label="Verliehen an"><input maxLength={160} value={draft.lent} onChange={e => change('lent', e.target.value)} /></Field>
        <Field label="Versicherung"><input maxLength={160} value={draft.insurance} onChange={e => change('insurance', e.target.value)} /></Field>
        <label className="note-detail-check"><input type="checkbox" checked={draft.favorite} onChange={e => change('favorite', e.target.checked)} /> Favorit</label>
      </fieldset>
      <ErrorMessage text={invalid ? 'Gib den Kaufpreis mit höchstens zwei Nachkommastellen ein.' : error} />
      {notice && <p role="status">{notice}</p>}
      <button className="btn secondary compact" type="submit" disabled={busy || invalid || !dirty}>{busy ? 'Speichert …' : 'Sammlerdetails speichern'}</button>
    </form>
  </details>;
}
