import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { BackLink, ErrorMessage, Field } from './ui';
import './Feedback.css';

const categories = { suggestion: 'Idee', bug: 'Fehler', catalog: 'Katalog-Korrektur', other: 'Sonstiges' } as const;
type Category = keyof typeof categories;
const limit = 2000;

export function Feedback() {
  const [category, setCategory] = useState<Category>('suggestion');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const sending = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    const body = message.trim();
    setSaved(false); setError('');
    if (body.length < 5 || body.length > limit) { setError(`Schreib bitte eine Nachricht mit 5 bis ${limit} Zeichen.`); return; }
    if (!supabase) { setError('Supabase ist nicht verbunden.'); return; }
    sending.current = true; setBusy(true);
    try {
      // No read permission is needed: intentionally don't append .select().
      const { error: failure } = await supabase.from('banknote_feedback').insert({ category, message: body });
      if (failure) {
        if (failure.code === 'PGRST205' || failure.code === '42P01') setError('Feedback ist noch nicht eingerichtet. Die Feedback-Tabelle fehlt im Supabase-Projekt.');
        else if (failure.code === '42501') setError('Dein Konto darf kein Feedback speichern. Prüfe die Freischaltung in Supabase.');
        else setError('Speichern konnte nicht bestätigt werden. Dein Text bleibt im Formular.');
        return;
      }
      setMessage(''); setSaved(true);
    } catch {
      setError('Speichern konnte nicht bestätigt werden. Dein Text bleibt im Formular.');
    } finally { sending.current = false; setBusy(false); }
  }

  return <section className="feedback-page" aria-labelledby="feedback-title">
    <BackLink />
    <form className="panel feedback-panel" onSubmit={submit} aria-busy={busy}>
      <h2 id="feedback-title">Feedback</h2>
      <Field label="Kategorie"><select value={category} disabled={busy}
        onChange={event => { setCategory(event.target.value as Category); setSaved(false); }}>
        {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></Field>
      <Field label="Deine Nachricht" hint="Bitte keine Passwörter oder privaten Sammlungsdetails eintragen.">
        <textarea rows={6} required minLength={5} maxLength={limit} value={message} disabled={busy}
          placeholder="Was ist dir aufgefallen?" onChange={event => { setMessage(event.target.value); setSaved(false); }} />
      </Field>
      <div className="feedback-actions"><small>{message.length} / {limit} Zeichen</small>
        <button type="submit" className="btn primary" disabled={busy || message.trim().length < 5}>
          {busy ? 'Wird gespeichert …' : 'Feedback speichern'}
        </button>
      </div>
      <ErrorMessage text={error} />
      <p className="feedback-result" role="status">{saved ? 'Danke! Dein Feedback wurde gespeichert.' : ''}</p>
    </form>
  </section>;
}
