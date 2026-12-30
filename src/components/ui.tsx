import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { de, formatEur, labelKey } from '../lib/model';
import type { Metrics, Series, SeriesIdentity } from '../lib/model';

const paths = {
  edit: <><path d="M13.5 6.5l4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20z" /></>,
  moreDots: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  album: <><rect x="3" y="7" width="16" height="12" rx="2"/><path d="M7 4h12a2 2 0 0 1 2 2v10M6 13h1m8 0h1"/><circle cx="11" cy="13" r="2"/></>,
  banknote: <><rect x="2.5" y="5.5" width="19" height="13" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 12h.5m11 0h.5" /></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  image: <><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m3 17 5-4 3 3 4-5 6 6"/></>,
  upload: <><path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/></>,
  download: <><path d="M12 4v12m-5-5 5 5 5-5M4 16v4h16v-4"/></>,
  camera: <><path d="M8 6l1-2h6l1 2h4a1 1 0 0 1 1 1v12H3V7a1 1 0 0 1 1-1Z"/><circle cx="12" cy="12.5" r="3"/></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>,
  arrow: <path d="m9 6 6 6-6 6"/>,
  back: <path d="m11 5-7 7 7 7M4 12h16"/>,
  check: <path d="m5 12 4 4L19 6"/>,
};
export function Icon({ name, size = 20 }: { name: keyof typeof paths; size?: number }) {
  return <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}
export function PageTitle({ kicker, title, description, actions }: { kicker: string; title: string; description: string; actions?: ReactNode }) {
  return <div className="page-title">
    <div><p className="eyebrow">{kicker}</p><h1>{title}</h1><p className="intro">{description}</p></div>
    {actions && <div className="page-actions">{actions}</div>}
  </div>;
}
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}
export function IdentityFields({ value, change, series, prefix, includeName = true, nameLabel = 'Serie *' }: {
  value: SeriesIdentity; change: (value: SeriesIdentity) => void; series: readonly Series[]; prefix: string; includeName?: boolean; nameLabel?: string;
}) {
  function unique(labels: string[]) { return [...new Map(labels.map(label => [labelKey(label), label])).values()].sort(de.compare); }
  const inCountry = series.filter(row => labelKey(row.country) === labelKey(value.country));
  const inCurrency = inCountry.filter(row => labelKey(row.currency) === labelKey(value.currency));
  const fields = [
    { key: 'country', label: 'Land / Ausgabegebiet *', items: unique(series.map(row => row.country)), example: 'z. B. Deutschland' },
    { key: 'currency', label: 'Währung / Epoche *', items: unique(inCountry.map(row => row.currency)), example: 'z. B. Deutsche Mark' },
    { key: 'name', label: nameLabel, items: unique(inCurrency.map(row => row.name)), example: 'z. B. BBK3' },
  ] as const;
  return <>{fields.filter(field => includeName || field.key !== 'name').map(({ key, label, items, example }) => <div key={key}>
    <Field label={label}>
      <input required maxLength={120} list={`${prefix}-${key}`} value={value[key]} placeholder={example}
        onChange={event => change({ ...value, [key]: event.target.value })} />
    </Field>
    <datalist id={`${prefix}-${key}`}>{items.map(item => <option value={item} key={item} />)}</datalist>
  </div>)}</>;
}
export function ErrorMessage({ text }: { text: string }) {
  return text ? <p role="alert" className="error-message">{text}</p> : null;
}
export function Progress({ metrics, title, bar = true }: { metrics: Metrics; title: string; bar?: boolean }) {
  if (!metrics.total) return <p className="muted text-sm">Keine Soll-Nominale definiert</p>;
  const percentage = Math.round(100 * metrics.owned / metrics.total);
  return <div className="progress-line">
    <p><span>{metrics.owned} / {metrics.total}</span> vorhanden <span className="percent">{percentage} %</span></p>
    {bar && <progress aria-label={`Sammelfortschritt: ${title}`} value={metrics.owned} max={metrics.total} />}
  </div>;
}
export function Summary({ metrics }: { metrics: Metrics }) {
  return <dl className="summary-grid" aria-label="Gesamte Sammlung">
    <div><dt>Banknoten</dt><dd>{metrics.copies}</dd><small>Erfasste Exemplare</small></div>
    <div><dt>Nominale vorhanden</dt><dd>{metrics.owned} / {metrics.total}</dd><small>Belegte Soll-Slots</small></div>
    <div><dt>Geschätzter Wert</dt><dd>{metrics.valued ? formatEur(metrics.cents) : '–'}</dd><small>{metrics.valued} von {metrics.copies} bewertet</small></div>
  </dl>;
}
export function PhotoImage({ blob, alt, lazy = false }: { blob?: Blob; alt: string; lazy?: boolean }) {
  const [source, setSource] = useState<{ blob: Blob; url: string }>();
  useEffect(() => {
    if (!blob) { setSource(undefined); return; }
    const url = URL.createObjectURL(blob);
    setSource({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return blob && source && source.blob === blob
    ? <img src={source.url} alt={alt} loading={lazy ? 'lazy' : 'eager'} decoding="async" />
    : <Icon name="image" size={29} />;
}
export const albumPath = (id?: string) => id ? `/?serie=${encodeURIComponent(id)}` : '/';
export function BackLink({ id }: { id?: string }) {
  return <Link to={albumPath(id)} className="back-link"><Icon name="back" size={17} /> Zum Album</Link>;
}
