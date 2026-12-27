import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { deleteSeries, errorText, saveSeries } from '../lib/db';
import { parseSlots } from '../lib/model';
import type { Series, SeriesIdentity } from '../lib/model';
import { albumPath, BackLink, ErrorMessage, Field, IdentityFields, PageTitle } from './ui';

export function SeriesForm({ series, existing, suggested }: { series: Series[]; existing?: Series; suggested?: string[] }) {
  const [identity, setIdentity] = useState<SeriesIdentity>(() => existing ?? { country: '', currency: '', name: '' });
  const [slots, setSlots] = useState(() => (suggested ?? existing?.expected ?? []).map(value => value.replace('.', ',')).join('; '));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try { navigate(albumPath(await saveSeries(identity, parseSlots(slots), existing?.id)), { replace: true }); }
    catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!existing || !window.confirm('Diese leere Serie samt Soll-Nominalen löschen?')) return;
    setBusy(true); setError('');
    try { await deleteSeries(existing.id); navigate('/', { replace: true }); }
    catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  return <>
    <BackLink id={existing?.id} />
    <PageTitle kicker="SAMMELZIELE" title={existing ? 'Serie bearbeiten' : 'Neue Serie'}
      description="Lege fest, welche Nennwerte du sammeln möchtest. Änderungen an den Soll-Nominalen löschen keine bereits erfassten Scheine." />
    {suggested && <p className="inline-message">Vorschlag aus dem Weltkatalog. Passe die Soll-Nennwerte bei Bedarf an und bestätige mit „Serie speichern“.</p>}
    <form className="form-stack" onSubmit={submit}>
      <fieldset disabled={busy} className="panel form-panel">
        <legend>Serie</legend>
        <div className="fields-grid"><IdentityFields value={identity} change={setIdentity} series={series} prefix="series" /></div>
        <Field label="Soll-Nominale" hint="Trenne Werte durch Semikolon, Zeilenumbruch oder Komma mit Leerzeichen. Dezimalwerte wie 0,5 sind möglich. Leer lassen, wenn noch kein Soll feststeht.">
          <textarea value={slots} onChange={event => setSlots(event.target.value)} rows={4} maxLength={7000} placeholder="5; 10; 20; 50; 100; 200; 500" />
        </Field>
      </fieldset>
      <ErrorMessage text={error} />
      <div className="form-actions">
        <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Wird gespeichert …' : 'Serie speichern'}</button>
        <Link to={albumPath(existing?.id)} className="btn secondary">Abbrechen</Link>
        {existing && <button type="button" className="btn danger" onClick={() => void remove()} disabled={busy}>Serie löschen</button>}
      </div>
    </form>
  </>;
}
