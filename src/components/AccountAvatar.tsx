import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { ErrorMessage, Icon } from './ui';
import './AccountAvatar.css';

const motifs = [
  ['initialen', 'Initialen'], ['banknote', 'Banknote'], ['atlas', 'Globus'], ['stern', 'Stern'], ['berg', 'Berge'],
  ['kompass', 'Kompass'], ['rosette', 'Rosette'], ['schiff', 'Schiff'], ['blatt', 'Blatt'], ['krone', 'Krone'],
] as const;
const tones = [
  ['gold', 'Gold'], ['jade', 'Jade'], ['meer', 'Meeresblau'], ['koralle', 'Koralle'], ['flieder', 'Flieder'],
  ['kupfer', 'Kupfer'], ['minze', 'Minze'], ['indigo', 'Indigo'], ['sand', 'Sand'], ['silber', 'Silber'],
] as const;
const patterns = [['glatt', 'Glatt'], ['strahlen', 'Strahlen'], ['gravur', 'Gravur'], ['wellen', 'Wellen'], ['raster', 'Raster']] as const;
const rings = [['ohne', 'Ohne Ring'], ['fein', 'Feine Linie'], ['doppel', 'Doppellinie'], ['punkte', 'Punktrand']] as const;
type Avatar = { motif: typeof motifs[number][0]; tone: typeof tones[number][0]; pattern: typeof patterns[number][0]; ring: typeof rings[number][0]; monogram: string };
export const avatarMetadataKey = 'banknotenalbum_avatar';
const standard: Avatar = { motif: 'initialen', tone: 'gold', pattern: 'glatt', ring: 'ohne', monogram: '' };
function label(value: string) {
  return Array.from(value.normalize('NFC').toLocaleUpperCase('de').replace(/[^\p{L}\p{N}]/gu, '')).slice(0, 2).join('');
}
function encode({ motif, tone, pattern, ring, monogram }: Avatar) {
  return pattern === 'glatt' && ring === 'ohne' && !monogram ? `${motif}:${tone}` : `v2:${motif}:${tone}:${pattern}:${ring}:${monogram}`;
}
function decode(value: unknown): Avatar {
  if (typeof value !== 'string' || value.length > 128) return standard;
  const parts = value.split(':');
  const versioned = parts[0] === 'v2' && parts.length === 6;
  if (!versioned && parts.length !== 2) return standard;
  const [m, t, p, r, text] = versioned ? parts.slice(1) : [...parts, 'glatt', 'ohne', ''];
  const motif = motifs.find(([id]) => id === m)?.[0];
  const tone = tones.find(([id]) => id === t)?.[0];
  const pattern = patterns.find(([id]) => id === p)?.[0];
  const ring = rings.find(([id]) => id === r)?.[0];
  return motif && tone && pattern && ring && text === label(text) ? { motif, tone, pattern, ring, monogram: text } : standard;
}
const presets: readonly [string, Avatar][] = [
  ['Klassik', standard],
  ['Gravur', { ...standard, motif: 'rosette', tone: 'kupfer', pattern: 'gravur', ring: 'doppel' }],
  ['Atlas', { ...standard, motif: 'atlas', tone: 'indigo', pattern: 'raster', ring: 'fein' }],
  ['Monogramm', { ...standard, tone: 'flieder', pattern: 'wellen', ring: 'punkte' }],
  ['Expedition', { ...standard, motif: 'kompass', tone: 'jade', pattern: 'strahlen', ring: 'doppel' }],
  ['Medaillon', { ...standard, motif: 'krone', tone: 'sand', pattern: 'gravur', ring: 'fein' }],
];
function AvatarMark({ motif, name, monogram }: { motif: Avatar['motif']; name: string; monogram: string }) {
  if (motif === 'initialen') return <span className="avatar-monogram">{monogram || Array.from((name.trim() || 'Mein Konto').toLocaleUpperCase('de')).slice(0, 2).join('')}</span>;
  if (motif === 'banknote') return <Icon name="banknote" size={22} />;
  return <svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    {motif === 'atlas' && <><circle cx="12" cy="12" r="8.5" /><ellipse cx="12" cy="12" rx="3.8" ry="8.5" /><path d="M4 12h16" /></>}
    {motif === 'stern' && <path d="m12 3 2.7 5.7 6.3.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.6l6.3-.9L12 3Z" />}
    {motif === 'berg' && <path d="M3 19 9.2 7l3.2 6.1L15.7 7 22 19H3Zm4-7.7 2.2 1.4 2.4-1.3" />}
    {motif === 'kompass' && <><circle cx="12" cy="12" r="8.5" /><path d="m15.7 8.3-2.1 5.3-5.3 2.1 2.1-5.3 5.3-2.1Z" /></>}
    {motif === 'rosette' && <><path d="M12 4c1-2 5-1 5 2 3-1 5 3 3 5 2 2 1 6-2 6 0 3-4 5-6 2-2 3-6 1-6-2-3 0-4-4-2-6-2-2 0-6 3-5 0-3 4-4 5-2Z" /><circle cx="12" cy="12" r="3.1" /></>}
    {motif === 'schiff' && <path d="M12 4v11M12 5 6 13h6m1-6 5 6h-5M3 16h18l-3 4H6l-3-4Z" />}
    {motif === 'blatt' && <path d="M5 19c8-1 13-6 14-14-8 0-14 4-14 11m-1 4 9-9m-4 4v-4m0 4h4" />}
    {motif === 'krone' && <path d="m4 8 4 4 4-6 4 6 4-4-2 9H6L4 8Zm3 12h10" />}
  </svg>;
}
export function AccountAvatar({ name, value }: { name: string; value?: unknown }) {
  const { motif, tone, pattern, ring, monogram } = decode(value);
  return <span className="account-avatar" data-tone={tone} data-pattern={pattern} data-ring={ring} aria-hidden="true"><AvatarMark motif={motif} monogram={monogram} name={name} /></span>;
}
function randomItem<T>(items: readonly T[]): T { return items[Math.floor(Math.random() * items.length)]; }
export function AvatarEditor({ name, value, offline }: { name: string; value: unknown; offline: boolean }) {
  const current = encode(decode(value));
  const [saved, setSaved] = useState(current);
  const [draft, setDraft] = useState(current);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [toast, setToast] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const inFlight = useRef(false);
  const mounted = useRef(false);
  useEffect(() => { setSaved(current); setDraft(current); }, [current]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; window.clearTimeout(timer.current); };
  }, []);
  const avatar = decode(draft);
  const dirty = draft !== saved;
  function choose(next: Avatar) { setDraft(encode(next)); setFailed(false); }
  function surprise() {
    const next = { ...standard, motif: randomItem(motifs)[0], tone: randomItem(tones)[0], pattern: randomItem(patterns)[0], ring: randomItem(rings)[0] };
    choose(encode(next) === draft ? { ...next, tone: next.tone === 'gold' ? 'jade' : 'gold' } : next);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || offline || inFlight.current || !dirty) return;
    inFlight.current = true; setSaving(true); setFailed(false);
    try {
      const { error } = await supabase.auth.updateUser({ data: { [avatarMetadataKey]: draft === encode(standard) ? null : draft } });
      if (error) throw error;
      if (!mounted.current) return;
      setSaved(draft); setToast(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setToast(false), 3000);
    } catch { if (mounted.current) setFailed(true); }
    finally { inFlight.current = false; if (mounted.current) setSaving(false); }
  }
  return <form className="panel content-panel account-form avatar-editor" onSubmit={event => void save(event)} data-app-update-block={saving ? true : undefined}>
    <div className="avatar-editor-intro"><span className="avatar-preview"><AccountAvatar name={name} value={draft} /></span>
      <div><h2>Avatar gestalten</h2><p>Wähle eine Vorlage oder kombiniere Motiv, Farbe, Muster und Rand.</p></div></div>
    <fieldset className="avatar-editor-field" disabled={saving}>
      <legend>Vorlagen</legend>
      <div className="avatar-presets">{presets.map(([title, preset]) => <button key={title} type="button" className="avatar-preset"
        aria-pressed={draft === encode(preset)} onClick={() => choose(preset)}><AccountAvatar name={name} value={encode(preset)} /><span>{title}</span></button>)}</div>
      <details className="avatar-custom">
        <summary>Feinjustieren</summary>
        <div className="avatar-custom-grid">
          <label>Motiv<select aria-label="Motiv" value={avatar.motif} onChange={(event: ChangeEvent<HTMLSelectElement>) => { const found = motifs.find(([id]) => id === event.target.value); if (found) choose({ ...avatar, motif: found[0] }); }}>{motifs.map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select></label>
          <label>Muster<select aria-label="Muster" value={avatar.pattern} onChange={event => { const found = patterns.find(([id]) => id === event.target.value); if (found) choose({ ...avatar, pattern: found[0] }); }}>{patterns.map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select></label>
          <label>Rand<select aria-label="Rand" value={avatar.ring} onChange={event => { const found = rings.find(([id]) => id === event.target.value); if (found) choose({ ...avatar, ring: found[0] }); }}>{rings.map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select></label>
          {avatar.motif === 'initialen' && <label>Eigenes Monogramm<input type="text" maxLength={8} autoComplete="off" value={avatar.monogram} placeholder="z. B. MH" onChange={event => choose({ ...avatar, monogram: label(event.target.value) })} /></label>}
        </div>
        <div className="avatar-tones" role="group" aria-label="Farbe">{tones.map(([id, title]) => <button type="button" key={id} className="avatar-tone" data-tone={id}
          aria-label={title} title={title} aria-pressed={avatar.tone === id} onClick={() => choose({ ...avatar, tone: id })}><span>{avatar.tone === id && <Icon name="check" size={14} />}</span></button>)}</div>
      </details>
      <div className="avatar-editor-actions">
        <button className="btn primary" type="submit" disabled={!dirty || offline}>{saving ? 'Speichert …' : 'Avatar speichern'}</button>
        <button className="btn secondary compact" type="button" onClick={surprise}>Zufallsdesign</button>
        <button className="btn quiet compact" type="button" disabled={!dirty} onClick={() => choose(decode(saved))}>Verwerfen</button>
      </div>
    </fieldset>
    {offline && <p className="muted avatar-offline">Zum Speichern brauchst du Internet.</p>}
    <ErrorMessage text={failed ? 'Avatar konnte nicht gespeichert werden. Versuch es erneut.' : ''} />
    <div className="avatar-toast-anchor" role="status" aria-live="polite" aria-atomic="true">{toast && <span className="avatar-toast"><Icon name="check" size={17} /> Avatar gespeichert</span>}</div>
  </form>;
}
