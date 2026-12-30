import { useEffect, useId, useRef, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { addCatalogTarget, errorText } from '../lib/db';
import { withAppUpdateBlock } from '../lib/app-update-guard';
import { useAlbumViewer } from '../lib/usePhotos';
import { formatDenomination } from '../lib/model';
import type { Series } from '../lib/model';
import { catalogNotePath, referenceFromCatalog } from '../lib/catalog';
import type { CatalogEntry } from '../lib/catalog';
import { issueArea } from '../lib/atlas';
import { ErrorMessage } from './ui';
import { banknoteProfile } from '../lib/catalogProfiles';
import { CountryFlag } from './CountryFlag';
import './Catalog.css';

export function ProfileDialog({ entry, value, existing, copies, close }: { entry: CatalogEntry; value: string; existing?: Series; copies: number; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const dismiss = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const viewer = useAlbumViewer();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  async function addTarget() {
    if (viewer || existing || saved || saving) return;
    setSaving(true); setError('');
    try {
      await withAppUpdateBlock(() => addCatalogTarget(entry, entry.expected, referenceFromCatalog(entry)));
      setSaved(true);
    } catch (err) { setError(errorText(err)); }
    finally { setSaving(false); }
  }
  const data = banknoteProfile(entry.id, value);
  const name = `${formatDenomination(value)} ${entry.code || entry.currency}`;
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    dismiss.current?.focus();
    return () => { if (node.open) node.close(); };
  }, []);
  function closeDialog() {
    dialog.current?.close();
    close();
  }
  return <dialog className="bank-profile" ref={dialog} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); closeDialog(); }}
    onClick={event => { if (event.target === event.currentTarget) closeDialog(); }}>
    <div className="bank-profile-content">
      <header className="bank-profile-header">
        <div><p className="eyebrow country-inline"><CountryFlag country={entry.country} />{entry.country}</p><h2 id={titleId}>{name}</h2></div>
        <button ref={dismiss} type="button" className="btn secondary compact" onClick={closeDialog}>Schließen</button>
      </header>
      <div className="bank-profile-main" role="region" aria-label="Angaben und Quellen" tabIndex={0}>
        <p className="bank-profile-series">{entry.name}</p>
        {existing && <p className="profile-collection-status">
          {copies > 0 ? `${copies} im Album` : existing.expected.includes(value) ? 'Fehlt im Sammelziel' : existing.expected.length ? 'Nicht im Sammelziel' : 'Kein Sammelziel'}
          {copies > 0 && !existing.expected.includes(value) && existing.expected.length > 0 && ' · außerhalb des Sammelziels'}
        </p>}
        {data ? <>
          {(data.issued || data.color || data.material) && <dl className="bank-profile-quick">
            {data.issued && <div><dt>Ausgabe</dt><dd>{data.issued}</dd></div>}
            {data.color && <div><dt>Hauptfarbe</dt><dd>{data.color}</dd></div>}
            {data.material && <div><dt>Material</dt><dd>{data.material}</dd></div>}
          </dl>}
          {(data.front || data.back) && <dl className="bank-profile-facts">
            {data.front && <div><dt>Vorderseite</dt><dd>{data.front}</dd></div>}
            {data.back && <div><dt>Rückseite</dt><dd>{data.back}</dd></div>}
          </dl>}
          {data.detail?.split('\n\n').map((paragraph, i) => <p key={i} className="bank-profile-detail">{paragraph}</p>)}
          <div className="bank-profile-reference"><span>{data.references.length === 1 ? 'Quelle' : 'Quellen'}</span>
            <ul>{data.references.map(reference => <li key={reference.url}><a href={reference.url} target="_blank" rel="noopener noreferrer">{reference.name} ↗</a></li>)}</ul>
          </div>
        </> : <>
          <p className="bank-profile-reference"><a href={entry.source} target="_blank" rel="noopener noreferrer">Quelle zum Katalogeintrag ↗</a></p>
        </>}
        {saved && <p role="status" className="catalog-saved">Sammelziel gespeichert. Es wurden keine Scheine eingetragen.</p>}
        <ErrorMessage text={error} />
      </div>
      {!viewer && <footer className="bank-profile-actions">
        {!existing && <button className="btn secondary" type="button" disabled={saving || saved} onClick={() => void addTarget()}>
          {saving ? 'Wird gespeichert …' : 'Als Sammelziel übernehmen'}
        </button>}
        {existing && !existing.expected.length && <Link className="btn secondary" to={`/serie/${existing.id}?${new URLSearchParams({ katalog: entry.id })}`} onClick={closeDialog}>Soll-Nennwerte vorschlagen</Link>}
        <Link className="btn primary" to={catalogNotePath(entry, value)} onClick={closeDialog}>Schein ins Album eintragen</Link>
      </footer>}
    </div>
  </dialog>;
}

export function CatalogRedirect({ to }: { to: string }) {
  const { search, hash } = useLocation();
  const old = new URLSearchParams(search);
  const next = new URLSearchParams();
  const query = old.get('suche') || old.get('q');
  if (query) next.set('suche', query);
  const land = old.get('land');
  const area = old.get('gebiet') || (land ? issueArea(land).id : '');
  if (area) next.set('gebiet', area);
  for (const key of ['region', 'art', 'wert']) {
    const value = old.get(key);
    if (value) next.set(key, value);
  }
  if (old.get('alle') === '1') next.set('ansicht', 'alle');
  return <Navigate replace to={{ pathname: to, search: next.toString() ? `?${next}` : '', hash }} />;
}
