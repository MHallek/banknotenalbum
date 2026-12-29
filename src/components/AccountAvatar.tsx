import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { ErrorMessage, Icon } from './ui';
import './AccountAvatar.css';

const motifs = [
  ['initialen', 'Initialen'], ['banknote', 'Banknote'], ['atlas', 'Globus'],
  ['stern', 'Stern'], ['berg', 'Berge'],
] as const;
const tones = [
  ['gold', 'Gold'], ['jade', 'Jade'], ['meer', 'Meeresblau'],
  ['koralle', 'Koralle'], ['flieder', 'Flieder'],
] as const;
type Avatar = { motif: typeof motifs[number][0]; tone: typeof tones[number][0] };
export const avatarMetadataKey = 'banknotenalbum_avatar';
const standard: Avatar = { motif: 'initialen', tone: 'gold' };
const encode = ({ motif, tone }: Avatar) => `${motif}:${tone}`;
function decode(value: unknown): Avatar {
  if (typeof value !== 'string') return standard;
  const [motif, tone, extra] = value.split(':', 3);
  const m = motifs.find(([id]) => id === motif)?.[0];
  const t = tones.find(([id]) => id === tone)?.[0];
  return !extra && m && t && value === `${m}:${t}` ? { motif: m, tone: t } : standard;
}

function AvatarMark({ motif, name }: { motif: Avatar['motif']; name: string }) {
  if (motif === 'initialen') return Array.from((name.trim() || 'Mein Konto').toLocaleUpperCase('de')).slice(0, 2).join('');
  if (motif === 'banknote') return <Icon name="banknote" size={22} />;
  return <svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    {motif === 'atlas' && <><circle cx="12" cy="12" r="8.5" /><ellipse cx="12" cy="12" rx="3.8" ry="8.5" /><path d="M4 12h16" /></>}
    {motif === 'stern' && <path d="m12 3 2.7 5.7 6.3.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.6l6.3-.9L12 3Z" />}
    {motif === 'berg' && <path d="M3 19 9.2 7l3.2 6.1L15.7 7 22 19H3Zm4-7.7 2.2 1.4 2.4-1.3" />}
  </svg>;
}

export function AccountAvatar({ name, value }: { name: string; value?: unknown }) {
  const { motif, tone } = decode(value);
  return <span className="account-avatar" data-tone={tone} aria-hidden="true"><AvatarMark motif={motif} name={name} /></span>;
}

export function AvatarEditor({ name, value, offline }: { name: string; value: unknown; offline: boolean }) {
  const current = encode(decode(value));
  const [draft, setDraft] = useState(current);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<'saved' | 'error'>();
  useEffect(() => { setDraft(current); }, [current]);
  const { motif, tone } = decode(draft);
  const dirty = draft !== current;
  function choose(next: Avatar) { setDraft(encode(next)); setFeedback(undefined); }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || offline || saving || !dirty) return;
    setSaving(true); setFeedback(undefined);
    try {
      const { error } = await supabase.auth.updateUser({ data: { [avatarMetadataKey]: draft === encode(standard) ? null : draft } });
      if (error) throw error;
      setFeedback('saved');
    } catch { setFeedback('error'); }
    finally { setSaving(false); }
  }
  return <form className="panel content-panel account-form avatar-editor" onSubmit={event => void save(event)}
    data-app-update-block={saving || dirty ? true : undefined}>
    <div className="avatar-editor-intro">
      <div className="avatar-preview"><AccountAvatar name={name} value={draft} /></div>
      <div><h2>Avatar gestalten</h2><p>Wähle ein Motiv und eine Farbe für dein Kontosymbol.</p></div>
    </div>
    <fieldset disabled={offline || saving}>
      <div className="avatar-choices" role="group" aria-label="Motiv">
        {motifs.map(([id, label]) => <button key={id} type="button" className="avatar-choice" aria-pressed={motif === id}
          onClick={() => choose({ motif: id, tone })}><span aria-hidden="true"><AvatarMark motif={id} name={name} /></span>{label}</button>)}
      </div>
      <div className="avatar-tones" role="group" aria-label="Farbe">
        {tones.map(([id, label]) => <button key={id} type="button" className="avatar-tone" data-tone={id} aria-label={label}
          aria-pressed={tone === id} title={label} onClick={() => choose({ motif, tone: id })}>
          <span aria-hidden="true">{tone === id && <Icon name="check" size={16} />}</span></button>)}
      </div>
      <div className="avatar-editor-actions">
        <button type="submit" className="btn primary compact" disabled={!dirty}>{saving ? 'Wird gespeichert …' : 'Avatar speichern'}</button>
        {draft !== encode(standard) && <button type="button" className="btn quiet compact" onClick={() => choose(standard)}>Standard wählen</button>}
        {dirty && <button type="button" className="btn quiet compact" onClick={() => choose(decode(current))}>Verwerfen</button>}
      </div>
    </fieldset>
    {offline && <p className="muted">Zum Speichern brauchst du Internet.</p>}
    {feedback === 'saved' && <p role="status" className="account-notice">Avatar gespeichert.</p>}
    {feedback === 'error' && <ErrorMessage text="Avatar konnte nicht gespeichert werden. Versuch es noch einmal." />}
  </form>;
}
