import { useMemo, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { deleteNote, errorText, saveNote } from '../lib/db';
import { openPhotoForCrop, suggestCrop } from '../lib/images';
import { PhotoCrop } from './PhotoCrop';
import type { CropDraft } from './PhotoCrop';
import { usePhotos } from '../lib/usePhotos';
import { isUnassigned, NO_SERIES_NAME } from '../lib/series-assignment';
import { de, decimal, NOTE_LIMIT, parseEur, TEXT_LIMIT } from '../lib/model';
import type { Note, PhotoChanges, Series, SeriesIdentity, Side } from '../lib/model';
import type { CatalogEntry } from '../lib/catalog';
import { albumPath, BackLink, ErrorMessage, Field, Icon, IdentityFields, PhotoImage } from './ui';

type TextKey = 'denomination' | 'year' | 'serial' | 'originNote' | 'frontMotif' | 'frontNote' | 'backMotif' | 'backNote' | 'eurCents' | 'condition';
function initialFields(note?: Note, preset = ''): Record<TextKey, string> {
  return {
    denomination: (note?.denomination ?? preset).replace('.', ','), year: String(note?.year ?? ''), serial: note?.serial ?? '',
    originNote: note?.originNote ?? '',
    frontMotif: note?.frontMotif ?? '', frontNote: note?.frontNote ?? '', backMotif: note?.backMotif ?? '', backNote: note?.backNote ?? '',
    eurCents: note?.eurCents === undefined ? '' : (note.eurCents / 100).toFixed(2).replace('.', ','),
    condition: String(note?.condition ?? ''),
  };
}
const sideLabels = { front: 'Vorderseite', back: 'Rückseite' };

function PhotoField({ side, blob, update, pending }: { side: Side; blob?: Blob; update: (value: Blob | null) => void; pending: (delta: number) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<(CropDraft & { input: Blob }) | null>(null);
  const [original, setOriginal] = useState<Blob>();
  const label = sideLabels[side];
  async function prepare(file: Blob) {
    if (busy || draft) return;
    setBusy(true); pending(1); setError('');
    try {
      const source = await openPhotoForCrop(file);
      let suggestion: CropDraft['suggestion'];
      try { suggestion = suggestCrop(source); } catch { /* Der manuelle Zuschnitt bleibt verfügbar. */ }
      setDraft({ source, suggestion, input: file });
    } catch (err) { pending(-1); setError(errorText(err)); }
    finally { setBusy(false); }
  }
  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) void prepare(file);
  }
  function closeCrop() { setDraft(null); pending(-1); }
  return <div className="photo-field">
    <div className="photo-preview"><PhotoImage blob={blob} alt={`Foto der ${label}`} />{!blob && <span>Kein Foto</span>}</div>
    <div className="photo-buttons">
      <label className="btn secondary compact file-button"><Icon name="upload" size={17} /> Datei wählen
        <input className="sr-only" type="file" accept="image/*" aria-label={`${label}: Bilddatei wählen`} onChange={choose} disabled={busy || Boolean(draft)} />
      </label>
      <label className="btn secondary compact file-button"><Icon name="camera" size={17} /> Kamera
        <input className="sr-only" type="file" accept="image/*" capture="environment" aria-label={`${label}: Kamera öffnen`} onChange={choose} disabled={busy || Boolean(draft)} />
      </label>
      {blob && <>
        <button className="btn secondary compact" type="button" disabled={busy || Boolean(draft)} onClick={() => void prepare(original ?? blob)}>Zuschneiden</button>
        <button className="btn quiet compact" type="button" disabled={busy || Boolean(draft)} onClick={() => { update(null); setOriginal(undefined); setError(''); }}>Foto entfernen</button>
      </>}
    </div>
    {busy && <p role="status" className="muted text-sm">Foto wird geöffnet und nach Kanten durchsucht …</p>}
    <ErrorMessage text={error} />
    {draft && <PhotoCrop draft={draft} sideLabel={label} onCancel={closeCrop}
      onAccept={image => { setOriginal(draft.input); update(image); closeCrop(); }} />}
  </div>;
}

export function NoteForm({ series, note, initialSeries, catalogEntry, preset = '' }: {
  series: Series[]; note?: Note; initialSeries?: Series; catalogEntry?: CatalogEntry; preset?: string;
}) {
  const picked = initialSeries ?? catalogEntry;
  const [identity, setIdentity] = useState<SeriesIdentity>(() => ({ country: picked?.country ?? '', currency: picked?.currency ?? '', name: picked?.name ?? '' }));
  const [choice, setChoice] = useState(() => initialSeries ? (isUnassigned(initialSeries) ? ':unassigned' : initialSeries.id) : catalogEntry ? ':new' : '');
  const options = useMemo(() => series.filter(row => !isUnassigned(row)).sort((a, b) => de.compare(a.country, b.country) ||
    de.compare(a.currency, b.currency) || de.compare(a.name, b.name)), [series]);
  const linked = options.find(row => row.id === choice);
  function selectSeries(value: string) {
    const next = options.find(row => row.id === value);
    setChoice(value);
    setIdentity(current => next ? { country: next.country, currency: next.currency, name: '' }
      : { ...current, name: choice === ':new' ? current.name : '' });
    setError('');
  }
  const [openedIn] = useState(() => note?.seriesId);
  const [fields, setFields] = useState(() => initialFields(note, preset));
  const [photos, setPhotos] = useState<PhotoChanges>({});
  const [pending, setPending] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { photos: storedPhotos, error: photoError, retry: retryPhotos } = usePhotos(note?.id);
  function update(key: TextKey, value: string) { setFields(current => ({ ...current, [key]: value })); }
  function input(key: TextKey) { return { value: fields[key], onChange: (event: ChangeEvent<HTMLInputElement>) => update(key, event.target.value) }; }
  function optionalText(key: TextKey) { return fields[key].trim() || undefined; }
  function effectivePhoto(side: Side) { return photos[side] === undefined ? storedPhotos?.[side] : photos[side] ?? undefined; }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || pending) return;
    setBusy(true); setError('');
    try {
      const rawYear = fields.year.trim();
      if (rawYear && (!/^\d{1,4}$/.test(rawYear) || Number(rawYear) < 1)) throw new Error('Druckjahr: Bitte ein Jahr zwischen 1 und 9999 eingeben.');
      const target = linked ? { mode: 'existing' as const, seriesId: linked.id }
        : choice === ':new' ? { mode: 'new' as const }
        : choice === ':unassigned' ? { mode: 'unassigned' as const } : undefined;
      if (!target) throw new Error('Wähle eine vorhandene Serie, „Neue Serie erstellen“ oder „Ohne Serie speichern“.');
      const id = await saveNote(linked ?? identity, {
        denomination: decimal(fields.denomination), year: rawYear ? Number(rawYear) : undefined, serial: optionalText('serial'),
        originNote: optionalText('originNote'),
        ...(note?.widthMm !== undefined ? { widthMm: note.widthMm } : {}),
        ...(note?.heightMm !== undefined ? { heightMm: note.heightMm } : {}),
        frontMotif: optionalText('frontMotif'), frontNote: optionalText('frontNote'),
        backMotif: optionalText('backMotif'), backNote: optionalText('backNote'),
        eurCents: parseEur(fields.eurCents), condition: fields.condition === '' ? undefined : Number(fields.condition),
      }, photos, target, note && openedIn ? { id: note.id, seriesId: openedIn } : undefined);
      navigate(albumPath(id), { replace: true });
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!note || !window.confirm('Diesen Schein und seine Fotos aus dem Album löschen?')) return;
    setBusy(true); setError('');
    try { await deleteNote(note.id); navigate(albumPath(note.seriesId), { replace: true }); }
    catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  return <>
    {catalogEntry ? <Link className="btn quiet compact" to="/katalog">← Zum Weltkatalog</Link> : <BackLink id={initialSeries?.id} />}
    {catalogEntry && <p className="inline-message">Aus dem Weltkatalog vorausgefüllt. Erst „Schein speichern“ legt dein Exemplar an.</p>}
    <form onSubmit={submit} className="form-stack">
      <fieldset disabled={busy} className="panel form-panel">
        <legend>Grunddaten</legend>
        <div className="fields-grid">
          <div className="note-series-choice"><Field label="Serie *">
            <select required aria-label="Serie" value={choice} onChange={event => selectSeries(event.target.value)}>
              <option value="" disabled>Bitte wählen …</option>
              {options.length > 0 && <optgroup label="Meine Serien">{options.map(row =>
                <option key={row.id} value={row.id}>{row.name} · {row.currency} · {row.country}</option>)}</optgroup>}
              {choice && !choice.startsWith(':') && !linked && <option value={choice} disabled>Serie nicht mehr verfügbar</option>}
              <option value=":new">+ Neue Serie erstellen</option>
              <option value=":unassigned">Ohne Serie speichern</option>
            </select>
          </Field></div>
          {linked && <p className="note-series-hint">{linked.country} · {linked.currency}</p>}
          {(choice === ':new' || choice === ':unassigned') && <IdentityFields value={identity} change={setIdentity}
            series={choice === ':new' ? options : series} prefix="note" includeName={choice === ':new'} nameLabel="Name der neuen Serie *" />}
          {choice === ':unassigned' && <p className="note-series-hint">Der Schein bleibt unter „{NO_SERIES_NAME}“ sichtbar, bis du ihn einsortierst.</p>}
          <Field label="Nennwert *" hint="Ohne Währungssymbol oder Tausendertrennzeichen."><input {...input('denomination')} required inputMode="decimal" maxLength={24} placeholder="z. B. 20" /></Field>
        </div>
      </fieldset>
      <fieldset disabled={busy} className="panel form-panel">
        <legend>Details</legend>
        <div className="fields-grid">
          <Field label="Druckjahr"><input {...input('year')} inputMode="numeric" maxLength={4} placeholder="z. B. 1992" /></Field>
          <Field label="Seriennummer"><input {...input('serial')} maxLength={TEXT_LIMIT} autoCapitalize="characters" spellCheck={false} /></Field>
          <Field label="Geschätzter Wert in EUR" hint="Manuell eingetragener Wert, kein Wechselkurs."><input {...input('eurCents')} inputMode="decimal" maxLength={12} placeholder="z. B. 12,50" /></Field>
          <Field label="Zustand" hint="0 = perfekt · 10 = sehr schlecht">
            <select value={fields.condition} onChange={event => update('condition', event.target.value)}>
              <option value="">Nicht angegeben</option>
              {Array.from({ length: 11 }, (_, n) => <option key={n} value={n}>{n === 0 ? '0 – perfekt' : n === 10 ? '10 – sehr schlecht' : n}</option>)}
            </select>
          </Field>
        </div>
      </fieldset>
      {note && storedPhotos === undefined && !photoError && <p role="status" className="muted">Gespeicherte Fotos werden geladen …</p>}
      {photoError && <div><ErrorMessage text={photoError} /><button type="button" className="btn secondary compact" onClick={retryPhotos}>Fotos erneut laden</button></div>}
      <fieldset disabled={busy} className="panel form-panel">
        <legend>Herkunft</legend>
        <Field label="Woher kommt der Schein?" hint="Optional: zum Beispiel Geschenk, Urlaubsfund, Tausch, Flohmarkt oder Kaufdatum.">
          <textarea value={fields.originNote} rows={3} maxLength={NOTE_LIMIT} onChange={event => update('originNote', event.target.value)} />
        </Field>
      </fieldset>
      <div className="fields-grid sides-grid">
        {(['front', 'back'] as const).map(side => <fieldset key={side} disabled={busy} className="panel form-panel">
          <legend>{sideLabels[side]}</legend>
          <PhotoField side={side} blob={effectivePhoto(side)} update={value => setPhotos(current => ({ ...current, [side]: value }))} pending={delta => setPending(count => count + delta)} />
          <Field label={`Motiv · ${sideLabels[side]}`}><input {...input(`${side}Motif`)} maxLength={TEXT_LIMIT} /></Field>
          <Field label={`Notiz · ${sideLabels[side]}`}><textarea value={fields[`${side}Note`]} rows={3} maxLength={NOTE_LIMIT} onChange={event => update(`${side}Note`, event.target.value)} /></Field>
        </fieldset>)}
      </div>
      <ErrorMessage text={error} />
      <div className="form-actions">
        <button type="submit" className="btn primary" disabled={busy || pending > 0}>{busy ? 'Wird gespeichert …' : 'Schein speichern'}</button>
        <Link to={catalogEntry ? '/katalog' : albumPath(initialSeries?.id)} className="btn secondary">Abbrechen</Link>
        {note && <button type="button" className="btn danger" disabled={busy || pending > 0} onClick={() => void remove()}>Schein löschen</button>}
      </div>
    </form>
  </>;
}
