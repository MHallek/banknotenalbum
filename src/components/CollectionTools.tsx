import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { deleteView, errorText, readSavedViews, saveView, undoNoteAction, undoState, workshopAction } from '../lib/db';
import type { AlbumData, WorkshopAction } from '../lib/db';
import { emptyFilters, filterError, filterNotes, MAX_BULK, moneyBound, tagsInput } from '../lib/collection-tools';
import type { Filters, SavedView } from '../lib/collection-tools';
import { formatDenomination, formatEur, labelKey } from '../lib/model';
import type { Note, Series } from '../lib/model';
import { isUnassigned } from '../lib/series-assignment';
import './CollectionTools.css';

const de = new Intl.Collator('de', { numeric: true });
const presets: { name: string; filter: Partial<Filters> }[] = [
  { name: 'Alle Euro-Scheine', filter: { currency: 'Euro' } },
  { name: 'Noch ohne Rückseite', filter: { photo: 'back' } },
  { name: 'Wert über 50 €', filter: { min: '50,01' } },
];
const niceDate = new Intl.DateTimeFormat('de-DE');
function quoteCsv(input: string | number | undefined) {
  const value = String(input ?? '');
  const safe = /^[\s\u0000-\u001f]*[=+\-@]|^[\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}
function exportRows(notes: Note[], byId: Map<string, Series>) {
  const rows: (string | number | undefined)[][] = [['Ausgabegebiet','Währung','Serie','Nennwert','Druckjahr','Zustand','Erhaltungsgrad','Geschätzter Wert EUR','Kaufpreis EUR','Tags','Favorit']];
  for (const n of notes) {
    const s = byId.get(n.seriesId);
    rows.push([s?.country, s?.currency, s?.name, formatDenomination(n.denomination), n.year, n.condition, n.grade,
      n.eurCents === undefined ? undefined : (n.eurCents / 100).toFixed(2).replace('.', ','),
      n.purchaseCents === undefined ? undefined : (n.purchaseCents / 100).toFixed(2).replace('.', ','), (n.tags ?? []).join('; '), n.favorite ? 'Ja' : 'Nein']);
  }
  const url = URL.createObjectURL(new Blob(['\uFEFF', rows.map(row => row.map(quoteCsv).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = 'banknoten-auswahl.csv'; document.body.append(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Metadata({ note, apply, busy, cancel }: { note: Note; apply: (patch: Record<string, unknown>) => void; busy: boolean; cancel: () => void }) {
  const [value, setValue] = useState({ tags: (note.tags ?? []).join('; '), value: note.purchaseCents === undefined ? '' : (note.purchaseCents / 100).toFixed(2).replace('.', ','),
    location: note.location ?? '', lent: note.lentTo ?? '', insurance: note.insurance ?? '', grade: note.grade ?? '', favorite: Boolean(note.favorite) });
  const price = moneyBound(value.value);
  const invalid = Boolean(value.value.trim() && price === undefined);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (invalid || busy) return;
    apply({ tags: tagsInput(value.tags), favorite: value.favorite, purchaseCents: price ?? null, location: value.location.trim() || null,
      lentTo: value.lent.trim() || null, insurance: value.insurance.trim() || null, grade: value.grade || null });
  }
  return <form className="wk-fields wk-detail" onSubmit={submit}>
    <label>Tags<input maxLength={1024} placeholder="Urlaub; Tausch" value={value.tags} onChange={e => setValue({ ...value, tags: e.target.value })} /></label>
    <label>Kaufpreis (EUR)<input inputMode="decimal" maxLength={12} value={value.value} onChange={e => setValue({ ...value, value: e.target.value })} /></label>
    <label>Erhaltungsgrad<select value={value.grade} onChange={e => setValue({ ...value, grade: e.target.value })}><option value="">Nicht angegeben</option><option value="UNC">UNC · unzirkuliert</option></select></label>
    <label>Aufbewahrung<input maxLength={160} placeholder="Album 3" value={value.location} onChange={e => setValue({ ...value, location: e.target.value })} /></label>
    <label>Verliehen an<input maxLength={160} value={value.lent} onChange={e => setValue({ ...value, lent: e.target.value })} /></label>
    <label>Versicherung<input maxLength={160} placeholder="Versicherer oder Policenhinweis" value={value.insurance} onChange={e => setValue({ ...value, insurance: e.target.value })} /></label>
    <label className="wk-check"><input type="checkbox" checked={value.favorite} onChange={e => setValue({ ...value, favorite: e.target.checked })} /> Favorit</label>
    {invalid && <p role="alert">Gib den Kaufpreis mit höchstens zwei Nachkommastellen ein.</p>}
    <div className="wk-actions"><button className="btn primary compact" disabled={busy || invalid}>Speichern</button><button type="button" className="btn quiet compact" onClick={cancel}>Schließen</button></div>
  </form>;
}

export function CollectionTools({ data }: { data: AlbumData }) {
  const [params, setParams] = useSearchParams();
  const trashMode = params.get('papierkorb') === '1';
  const [filters, setFilters] = useState<Filters>(() => ({ ...emptyFilters, condition: /^(UNC|unknown|[0-9]|10)$/.test(params.get('zustand') ?? '') ? params.get('zustand')! : '' }));
  const [showFilters, setShowFilters] = useState(Boolean(filters.condition));
  const [views, setViews] = useState<SavedView[]>([]);
  const [viewName, setViewName] = useState('');
  const [viewKey, setViewKey] = useState('');
  const [mode, setMode] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [batchTag, setBatchTag] = useState('');
  const [target, setTarget] = useState('');
  const [details, setDetails] = useState(params.get('schein') ?? '');
  const [page, setPage] = useState(1);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const byId = useMemo(() => new Map(data.series.map(s => [s.id, s])), [data.series]);
  const filtered = useMemo(() => filterNotes(data.notes, data.series, data.photoRefs, filters), [data, filters]);
  const focusedId = params.get('schein');
  const rows = trashMode ? data.trash : focusedId ? filtered.filter(n => n.id === focusedId) : filtered;
  const activeIds = useMemo(() => new Set(rows.map(n => n.id)), [rows]);
  const ids = selected.filter(id => activeIds.has(id));
  const selectedSet = new Set(ids);
  const picked = rows.filter(n => selectedSet.has(n.id));
  const visibleRows = rows.slice(0, page * 30);
  const currencies = [...new Set(data.series.map(s => s.currency))].sort(de.compare);
  const countries = [...new Set(data.series.map(s => s.country))].sort(de.compare);
  const batchTargets = data.series.filter(s => !isUnassigned(s) && picked.length && picked.every(n => {
    const from = byId.get(n.seriesId);
    return from && labelKey(from.country) === labelKey(s.country) && labelKey(from.currency) === labelKey(s.currency);
  })).sort((a,b) => de.compare(a.name,b.name));
  const validation = filterError(filters);
  useEffect(() => {
    let live = true;
    readSavedViews().then(items => { if (live) setViews(items); }).catch(e => { if (live) setError(errorText(e)); });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    let live = true;
    setToken(null);
    undoState().then(result => { if (live) setToken(result); }).catch(e => { if (live) setError(errorText(e)); });
    return () => { live = false; };
  }, [data.revision]);
  useEffect(() => {
    const grade = params.get('zustand');
    if (grade && /^(UNC|unknown|[0-9]|10)$/.test(grade)) {
      setFilters({ ...emptyFilters, condition: grade }); setShowFilters(true); setSelected([]); setPage(1);
    }
  }, [params]);
  function update<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters(current => ({ ...current, [key]: value })); setViewKey(''); setSelected([]); setPage(1);
    if (params.has('zustand') || params.has('schein')) setParams({}, { replace: true });
  }
  function applyFilters(next: Filters, key = '') {
    setFilters(next); setViewKey(key); setShowFilters(Object.keys(next).some(k => k !== 'query' && next[k as keyof Filters] !== emptyFilters[k as keyof Filters])); setSelected([]); setPage(1);
    if (params.has('zustand') || params.has('schein')) setParams({}, { replace: true });
  }
  async function run(fn: () => Promise<void>, msg: string, clear = false) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try { await fn(); setNotice(msg); if (clear) { setSelected([]); setTarget(''); } }
    catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }
  function action(kind: WorkshopAction, list: string[], message: string, next?: string, patch?: Record<string, unknown>) {
    return run(() => workshopAction(kind, list, data.revision, next, patch), message, kind !== 'details');
  }
  function toggle(id: string) { setSelected(current => current.includes(id) ? current.filter(x => x !== id) : current.length < MAX_BULK ? [...current,id] : current); }
  function switchPage(trash: boolean) { setParams(trash ? { papierkorb:'1' } : {}); setSelected([]); setPage(1); setMode(false); setDetails(''); }
  return <section className="wk" aria-label="Sammlung verwalten">
    <header className="wk-top"><div><Link to="/" className="wk-back">‹ Meine Sammlung</Link><h1>{trashMode ? 'Papierkorb' : 'Suchen & verwalten'}</h1></div>
      <div className="wk-actions"><button type="button" className="btn secondary compact" onClick={() => switchPage(!trashMode)}>{trashMode ? 'Zur Suche' : `Papierkorb${data.trash.length ? ` · ${data.trash.length}` : ''}`}</button>
      {token && <button type="button" title="Letzte Schein-Änderung außer Fotos zurücknehmen" className="btn quiet compact" disabled={busy} onClick={() => void run(async () => { await undoNoteAction(token); setToken(null); }, 'Letzte Schein-Datenänderung rückgängig gemacht.', true)}>↶ Rückgängig</button>}</div>
    </header>
    {error && <p className="wk-error" role="alert">{error}</p>}{notice && <p className="wk-notice" role="status">{notice}</p>}
    {!trashMode && <div className="panel wk-controls">
      <div className="wk-actions"><input className="wk-search" aria-label="Sammlung durchsuchen" placeholder="Schein, Serie, Motiv oder Herkunft …" type="search" value={filters.query} onChange={e => update('query',e.target.value)} maxLength={200} />
        <button className="btn secondary compact" type="button" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>Filter{showFilters ? ' −' : ' +'}</button>
        <button className="btn quiet compact" type="button" onClick={() => applyFilters(emptyFilters)}>Zurücksetzen</button></div>
      <details className="wk-views"><summary>Gespeicherte Ansichten{viewKey ? ` · ${views.find(v => v.id === viewKey)?.name ?? ''}` : ''}</summary>
        <div className="wk-actions">{presets.map(p => <button key={p.name} className="btn secondary compact" type="button" onClick={() => applyFilters({ ...emptyFilters, ...p.filter })}>{p.name}</button>)}</div>
        {views.map(v => <div className="wk-view" key={v.id}><button className="btn quiet compact" type="button" onClick={() => applyFilters(v.filters, v.id)}>{v.name}</button><button className="btn quiet compact" type="button" aria-label={`Ansicht ${v.name} löschen`} disabled={busy} onClick={() => void run(async () => { await deleteView(v.id); setViews(await readSavedViews()); if (viewKey === v.id) setViewKey(''); },'Ansicht entfernt.')}>Entfernen</button></div>)}
        <form className="wk-actions" onSubmit={e => { e.preventDefault(); const name = viewName.trim(); if (name && !validation) void run(async () => { await saveView(name, filters); setViews(await readSavedViews()); setViewName(''); },'Ansicht gespeichert.'); }}><input aria-label="Name der Ansicht" placeholder="Ansicht benennen" maxLength={80} value={viewName} onChange={e => setViewName(e.target.value)} /><button className="btn secondary compact" disabled={!viewName.trim() || busy || Boolean(validation)}>Filter speichern</button></form>
      </details>
      {showFilters && <div className="wk-fields wk-filters">
        <label>Tags (mit Semikolon)<input value={filters.tags} maxLength={200} onChange={e => update('tags',e.target.value)} /></label>
        <label>Ausgabegebiet<select value={filters.country} onChange={e => update('country',e.target.value)}><option value="">Alle</option>{countries.map(s => <option key={s}>{s}</option>)}</select></label>
        <label>Währung<select value={filters.currency} onChange={e => update('currency',e.target.value)}><option value="">Alle</option>{currencies.map(s => <option key={s}>{s}</option>)}</select></label>
        <label>Serie<select value={filters.series} onChange={e => update('series',e.target.value)}><option value="">Alle</option>{data.series.filter(s => !isUnassigned(s)).map(s => <option key={s.id} value={s.id}>{s.name} · {s.country} · {s.currency}</option>)}</select></label>
        <label>Zustand<select value={filters.condition} onChange={e => update('condition',e.target.value)}><option value="">Alle</option><option value="UNC">Nur UNC</option><option value="unknown">Ohne Angabe</option>{Array.from({ length: 11 }, (_, i) => <option key={i} value={i}>{i}</option>)}</select></label>
        <label>Fotos<select value={filters.photo} onChange={e => update('photo',e.target.value)}><option value="">Alle</option><option value="none">Ohne Foto</option><option value="front">Ohne Vorderseite</option><option value="back">Ohne Rückseite</option></select></label>
        {([['from','Druckjahr ab','numeric'],['to','Druckjahr bis','numeric'],['min','Wert ab (EUR)','decimal'],['max','Wert bis (EUR)','decimal'],['origin','Herkunft','text'],['motif','Motiv','text']] as const).map(([key,label,inputMode]) => <label key={key}>{label}<input inputMode={inputMode} maxLength={inputMode === 'text' ? 200 : 12} value={filters[key]} onChange={e => update(key,e.target.value)} /></label>)}
        {([['unassigned','Ohne Serie'],['duplicate','Dubletten'],['favorite','Nur Favoriten']] as const).map(([key,label]) => <label className="wk-check" key={key}><input type="checkbox" checked={filters[key]} onChange={e => update(key,e.target.checked)} /> {label}</label>)}
        <small>Dubletten = mehrere Exemplare desselben Nennwerts in derselben Serie.</small>
      </div>}
      {validation && <p className="wk-error" role="alert">{validation}</p>}
    </div>}
    <div className="wk-result wk-actions"><span>{rows.length} {rows.length === 1 ? 'Schein' : 'Scheine'}</span>
      {rows.length > 0 && <button className="btn secondary compact" type="button" aria-pressed={mode} onClick={() => { setMode(!mode); setSelected([]); }}>{mode ? 'Auswahl beenden' : 'Mehrfachauswahl'}</button>}</div>
    {mode && rows.length > 0 && <div className="panel wk-bulk"><div className="wk-actions"><strong>{ids.length} / {MAX_BULK} ausgewählt</strong><button className="btn quiet compact" type="button" onClick={() => setSelected(visibleRows.slice(0,MAX_BULK).map(n => n.id))}>Sichtbare auswählen</button><button className="btn quiet compact" type="button" onClick={() => setSelected([])}>Auswahl leeren</button></div>
      {trashMode ? <div className="wk-actions"><button className="btn secondary compact" type="button" disabled={busy || !ids.length} onClick={() => void action('restore',ids,'Scheine wiederhergestellt.')}>Wiederherstellen</button><button className="btn danger compact" type="button" disabled={busy || !ids.length} onClick={() => { if (window.confirm(`${ids.length} Scheine einschließlich Fotos endgültig löschen?`)) void action('purge',ids,'Scheine endgültig gelöscht.'); }}>Endgültig löschen</button></div>
      : <><div className="wk-actions"><input aria-label="Tags für Auswahl" placeholder="Tags für Auswahl" value={batchTag} maxLength={1024} onChange={e => setBatchTag(e.target.value)} /><button className="btn secondary compact" type="button" disabled={busy || !ids.length || !tagsInput(batchTag).length} onClick={() => void action('tags',ids,'Tags hinzugefügt.',undefined,{ tags:tagsInput(batchTag) })}>Tags hinzufügen</button></div>
      <div className="wk-actions"><select aria-label="Zielserie" value={batchTargets.some(s => s.id === target) ? target : ''} onChange={e => setTarget(e.target.value)}><option value="">Zielserie wählen</option>{batchTargets.map(s => <option key={s.id} value={s.id}>{s.name} · {s.currency}</option>)}</select><button className="btn secondary compact" type="button" disabled={busy || !batchTargets.some(s => s.id === target)} onClick={() => void action('move',ids,'Scheine zugeordnet.',target)}>Zuordnen</button></div>
      <div className="wk-actions"><button className="btn secondary compact" type="button" disabled={!ids.length} onClick={() => exportRows(picked,byId)}>CSV exportieren</button><button className="btn danger compact" type="button" disabled={busy || !ids.length} onClick={() => void action('trash',ids,'Scheine im Papierkorb.')}>In den Papierkorb</button></div>
      {ids.length > 0 && !batchTargets.length && <small>Eine gemeinsame Zielserie muss zu Land und Währung aller gewählten Scheine passen.</small>}</>}
    </div>}
    {!rows.length && <p className="wk-empty">{trashMode ? 'Der Papierkorb ist leer.' : 'Keine Scheine passen zu diesen Filtern.'}</p>}
    <ul className="wk-list">{visibleRows.map(note => {
      const series = byId.get(note.seriesId);
      return <li key={note.id} className="wk-row panel"><div className="wk-row-top">
        {mode && <input type="checkbox" aria-label={`${formatDenomination(note.denomination)} ${series?.currency ?? ''} auswählen`} checked={selectedSet.has(note.id)} onChange={() => toggle(note.id)} disabled={busy || (!selectedSet.has(note.id) && ids.length >= MAX_BULK)} />}
        <div className="wk-row-label"><strong>{formatDenomination(note.denomination)} {series?.currency}</strong><small>{[series?.country,series?.name,note.year,note.grade,note.eurCents === undefined ? '' : formatEur(note.eurCents),trashMode && note.deletedAt ? niceDate.format(new Date(note.deletedAt)) : ''].filter(Boolean).join(' · ')}</small>
          {!trashMode && note.tags?.length ? <div className="wk-tags">{note.tags.map((tag,i) => <button type="button" key={`${i}:${tag}`} onClick={() => { if (tag.includes(',') || tag.includes(';')) update('query',tag); else { update('tags',tag); setShowFilters(true); } }}>{tag}</button>)}</div> : null}</div>
        {trashMode ? <button className="btn quiet compact" type="button" disabled={busy} onClick={() => void action('restore',[note.id],'Schein wiederhergestellt.')}>Wiederherstellen</button>
          : <div className="wk-actions wk-row-actions"><button className="btn quiet compact wk-star" type="button" aria-label={note.favorite ? 'Favorit entfernen' : 'Als Favorit markieren'} aria-pressed={Boolean(note.favorite)} disabled={busy} onClick={() => void action('details',[note.id],note.favorite ? 'Favorit entfernt.' : 'Favorit gesetzt.',undefined,{ favorite:!note.favorite })}>{note.favorite ? '★' : '☆'}</button>
            <button className="btn secondary compact" type="button" aria-expanded={details === note.id} onClick={() => setDetails(details === note.id ? '' : note.id)}>Sammlerdetails</button>
            <Link className="btn quiet compact" to={`/schein/${encodeURIComponent(note.id)}`}>Bearbeiten</Link></div>}
        </div>{!trashMode && details === note.id && <Metadata key={`${note.id}:${data.revision}`} note={note} busy={busy} cancel={() => setDetails('')} apply={patch => void action('details',[note.id],'Sammlerdetails gespeichert.',undefined,patch)} />}
      </li>;
    })}</ul>
    {visibleRows.length < rows.length && <button className="btn secondary compact" type="button" onClick={() => setPage(p => p+1)}>Weitere Scheine anzeigen</button>}
  </section>;
}
