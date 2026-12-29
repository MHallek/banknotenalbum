import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { startEmpty } from '../lib/db';
import { albumSlots, formatDenomination, sumMetrics } from '../lib/model';
import type { CountryGroup, Note, Series, Side } from '../lib/model';
import { issueArea } from '../lib/atlas';
import { catalogById, referenceForSeries } from '../lib/catalog';
import { useAlbumViewer, usePhotos, useThumbnail } from '../lib/usePhotos';
import { buildPoster } from '../lib/poster';
import type { PhotoRef } from '../lib/collection-tools';
import { isUnassigned } from '../lib/series-assignment';
import { CountryFlag } from './CountryFlag';
import { CountryFactsDialog } from './CountryFacts';
import { CountryIndex } from './CountryIndex';
import { CollectionPoster } from './CollectionPoster';
import { SeriesReference } from './SeriesReference';
import { Vitrine } from './Vitrine';
import { Icon, PhotoImage } from './ui';
import { AlbumPrint } from './AlbumPrint';
import { collectionOf, matchesCountries, seriesOrder } from './album-view';
import './AlbumSlots.css';
import './AlbumPage.css';

const reset = { az: '', land: '', gebiet: '', suche: '', ansicht: '', luecken: '', sort: '' };
const toolbarMedia = '(max-width: 735px)';
function slotId(seriesId: string, value: string) { return `album-gap-${seriesId}-${value}`; }
function newNote(seriesId: string, value?: string) {
  const query = new URLSearchParams({ serie: seriesId });
  if (value !== undefined) query.set('nennwert', value);
  return `/neu?${query}`;
}

function AlbumActions({ label, children }: { label: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);
  return <div className={`album-actions${open ? ' is-open' : ''}`} ref={root} onBlur={event => {
    if (open && event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={event => {
    if (open && event.key === 'Escape') { event.stopPropagation(); setOpen(false); trigger.current?.focus(); }
  }}>
    <button ref={trigger} type="button" className="album-control album-actions-trigger" aria-label={label}
      aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}><Icon name="moreDots" /></button>
    <div id={id} className="album-action-items" onClick={event => {
      if (open && event.target instanceof Element && event.target.closest('a[href]')) setOpen(false);
    }}>{children}</div>
  </div>;
}

function NoteCard({ note, currency, open }: { note: Note; currency: string; open: () => void }) {
  const { ref, visible } = useThumbnail();
  const { photos } = usePhotos(visible ? note.id : undefined);
  const detail = [note.year, note.serial, note.frontMotif || note.backMotif].filter(Boolean).join(' · ');
  return <button ref={ref} type="button" className="note-card owned-card" aria-haspopup="dialog" onClick={open}
    aria-label={`${formatDenomination(note.denomination)} · ${currency}${detail ? ` · ${detail}` : ''} · vorhanden – in der Vitrine ansehen`}>
    <span className={`note-art${photos?.front && photos.back ? ' pair' : ''}`}>
      <PhotoImage blob={photos?.front ?? photos?.back} alt={photos?.front ? 'Vorderseite' : 'Rückseite'} lazy />
      {photos?.front && photos.back && <PhotoImage blob={photos.back} alt="Rückseite" lazy />}
    </span>
    <span className="note-body">
      <span className="note-value"><strong>{formatDenomination(note.denomination)}</strong><small>{currency}</small></span>
      <span className="album-owned-check" aria-hidden="true"><Icon name="check" size={15} /></span>
      {detail && <span className="note-detail">{detail}</span>}
    </span>
  </button>;
}

function MissingCard({ series, value, readOnly, showCatalog }: {
  series: Series; value: string; readOnly: boolean; showCatalog: (series: Series, value: string) => void;
}) {
  const timer = useRef<number | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const suppressed = useRef(false);
  function cancel() { window.clearTimeout(timer.current); start.current = null; }
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const label = formatDenomination(value);
  const content = <><strong>{label}</strong><span className="album-missing-label">Fehlt</span></>;
  const id = slotId(series.id, value);
  if (readOnly) return <div className="album-missing-slot" id={id} tabIndex={-1} title="Nur-Lese-Ansicht">{content}</div>;
  return <Link className="album-missing-slot" id={id} to={newNote(series.id, value)} aria-label={`Nennwert ${label} zu Serie ${series.name} hinzufügen`}
    title="Rechtsklick oder lang drücken: im Katalog nachschlagen"
    onContextMenu={event => { event.preventDefault(); cancel(); if (!suppressed.current) showCatalog(series, value); }}
    onKeyDown={event => {
      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
        event.preventDefault(); showCatalog(series, value);
      }
    }} onPointerDown={event => {
      suppressed.current = false;
      if (!event.isPrimary || event.pointerType !== 'touch') return;
      cancel(); start.current = { x: event.clientX, y: event.clientY };
      timer.current = window.setTimeout(() => { suppressed.current = true; showCatalog(series, value); }, 550);
    }} onPointerMove={event => {
      if (start.current && Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > 10) cancel();
    }} onPointerUp={cancel} onPointerLeave={cancel} onPointerCancel={cancel}
    onClick={event => { if (suppressed.current && event.detail !== 0) { event.preventDefault(); suppressed.current = false; } }}>
    <Icon name="plus" size={14} />{content}
  </Link>;
}

function SlotCatalog({ slot, close }: { slot: { series: Series; value: string }; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  const reference = referenceForSeries(slot.series);
  const entry = reference?.kind === 'catalog' ? catalogById(reference.catalogId) : undefined;
  const query = new URLSearchParams({ q: entry?.name ?? slot.series.name, wert: slot.value });
  if (entry) query.set('land', entry.country);
  return <dialog ref={dialog} className="album-slot-dialog" aria-labelledby={title} onClose={close}>
    <h2 id={title}>{formatDenomination(slot.value)} · {slot.series.currency}</h2>
    <p>{slot.series.name}</p>
    <div className="album-dialog-actions">
      <button type="button" className="album-control" onClick={() => dialog.current?.close()}>Schließen</button>
      <Link className="album-control" to={`/katalog?${query}`}>Im Katalog nachschlagen</Link>
    </div>
  </dialog>;
}

export function AlbumStatus({ error, offline = false, retry }: { error: boolean; offline?: boolean; retry: () => void }) {
  return <div className="album-page album-state" aria-busy={!error}>
    <div className="collection-toolbar"><div className="collection-heading"><h2>Meine Sammlung</h2></div></div>
    {error ? <section className="panel empty-state" role="alert">
      <h3>Sammlung konnte nicht geladen werden</h3>
      <p>{offline ? 'Es ist keine Offline-Kopie verfügbar. Öffne die Sammlung wieder mit Internet.' : 'Bitte versuche es erneut.'}</p>
      <button className="album-control" type="button" onClick={retry}>Erneut versuchen</button>
    </section> : <>
      <p className="sr-only" role="status">Sammlung wird geladen …</p>
      <div className="album-layout" aria-hidden="true">
        <div className="album-skeleton-index album-skeleton" />
        <div className="album-skeleton-content">
          <div className="album-skeleton album-skeleton-tools" />
          {[0, 1].map(key => <div className="album-skeleton-series" key={key}>
            <div className="album-skeleton album-skeleton-title" />
            <div className="album-skeleton-cards">{[0, 1, 2, 3].map(index => <div className="album-skeleton" key={index} />)}</div>
          </div>)}
        </div>
      </div>
    </>}
  </div>;
}

type OpenNote = { seriesId: string; startId: string; wall?: true; startSide?: Side };
type AlbumOffline = { offline: boolean; draftCount: number; syncIssue: boolean };
export function Album({ countries, onboarded, photoRefs, device }: {
  countries: CountryGroup[]; onboarded: boolean; photoRefs?: readonly PhotoRef[]; device?: AlbumOffline;
}) {
  const viewer = useAlbumViewer();
  const [params, setParams] = useSearchParams();
  const [vitrine, setVitrine] = useState<OpenNote | null>(null);
  const [infoCountry, setInfoCountry] = useState<string>();
  const [catalogSlot, setCatalogSlot] = useState<{ series: Series; value: string }>();
  const [gapFocus, setGapFocus] = useState<{ id: string }>();
  const [toolsOpen, setToolsOpen] = useState(false);
  const [countryOpen, setCountryOpen] = useState(false);
  const [desktopCountry, setDesktopCountry] = useState(true);
  const [compact, setCompact] = useState(() => window.matchMedia(toolbarMedia).matches);
  const [busy, setBusy] = useState(false);
  const [setupError, setSetupError] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [linksOpen, setLinksOpen] = useState(false);
  const bulkDialog = useRef<HTMLDialogElement>(null);
  const bulkId = useId();
  const page = useRef<HTMLDivElement>(null);
  const sticky = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const toolsTrigger = useRef<HTMLButtonElement>(null);
  const countryTrigger = useRef<HTMLButtonElement>(null);
  const incompleteTrigger = useRef<HTMLButtonElement>(null);
  const toolsId = useId();
  const countryId = useId();

  const letter = params.get('az') ?? '';
  const country = params.get('land') ?? '';
  const territory = params.get('gebiet') ?? '';
  const search = params.get('suche') ?? '';
  const searching = Boolean(search.trim());
  const ownedOnly = params.get('ansicht') === 'vorhanden';
  const incomplete = params.get('luecken') === 'ja';
  const order = seriesOrder(params.get('sort'));
  const target = params.get('serie');

  const totals = useMemo(() => sumMetrics(countries), [countries]);
  const relevant = useMemo(() => matchesCountries(countries, letter, country, territory), [countries, letter, country, territory]);
  const filtered = useMemo(() => collectionOf(relevant, search, ownedOnly, incomplete, order), [relevant, search, ownedOnly, incomplete, order]);
  const visibleGroups = useMemo(() => filtered.flatMap(row => row.currencies.flatMap(currency => currency.series)), [filtered]);
  const resultCount = visibleGroups.reduce((sum, group) => sum + group.owned.length, 0);
  const availableMissing = useMemo(() => visibleGroups.flatMap(group => group.missing.map(([value]) => ({ id: slotId(group.series.id, value), value, series: group.series }))), [visibleGroups]);
  const selectedMissing = availableMissing.filter(slot => selected.has(slot.id));
  const poster = useMemo(() => photoRefs ? buildPoster(countries, photoRefs) : [], [countries, photoRefs]);
  const wallSeries = vitrine?.wall ? countries.flatMap(row => row.currencies.flatMap(currency => currency.series)).find(group => group.series.id === vitrine.seriesId) : undefined;
  const vitrineGroup = vitrine && !vitrine.wall ? visibleGroups.find(group => group.series.id === vitrine.seriesId) : undefined;
  const vitrineSeries = wallSeries?.series ?? vitrineGroup?.series;
  const vitrineNotes = wallSeries?.notes ?? vitrineGroup?.owned ?? [];
  const areaLabel = territory ? countries.map(row => issueArea(row.label)).find(area => area.id === territory)?.label : undefined;
  const activeCountry = country ? countries.find(row => row.key === country)?.label : undefined;
  const chips = [
    ...(letter ? [{ key: 'az', label: `A–Z: ${letter}` }] : []),
    ...(country ? [{ key: 'land', label: activeCountry ?? 'Land' }] : []),
    ...(territory ? [{ key: 'gebiet', label: areaLabel ?? 'Ausgabegebiet' }] : []),
    ...(searching ? [{ key: 'suche', label: `Suche: ${search.trim()}` }] : []),
    ...(ownedOnly ? [{ key: 'ansicht', label: 'Nur vorhandene Scheine' }] : []),
    ...(incomplete ? [{ key: 'luecken', label: 'Nur unvollständige Serien' }] : []),
  ];
  const hasFilters = chips.length > 0;
  const canReset = hasFilters;

  function updateFilters(values: Record<string, string>, replace = false) {
    const next = new URLSearchParams(params);
    next.delete('serie');
    for (const [key, value] of Object.entries(values)) if (value) next.set(key, value); else next.delete(key);
    if (next.toString() !== params.toString()) setParams(next, { replace, preventScrollReset: true });
  }
  function resetFilters() {
    updateFilters(reset);
    if (!window.matchMedia(toolbarMedia).matches || toolsOpen) searchInput.current?.focus();
    else toolsTrigger.current?.focus();
  }
  function setSelection(active: boolean) { setSelectionMode(active); setSelected(new Set()); }
  function toggleSlot(id: string, checked: boolean) {
    setSelected(previous => { const next = new Set(previous); if (checked) next.add(id); else next.delete(id); return next; });
  }
  function openRandom() {
    let position = Math.floor(Math.random() * resultCount);
    for (const group of visibleGroups) {
      if (position < group.owned.length) { setVitrine({ seriesId: group.series.id, startId: group.owned[position].id }); return; }
      position -= group.owned.length;
    }
  }
  useEffect(() => {
    const media = window.matchMedia(toolbarMedia);
    const change = () => {
      const active = document.activeElement;
      const wasInTools = Boolean(active && document.getElementById(toolsId)?.contains(active));
      const wasInCountries = Boolean(active && document.getElementById(countryId)?.contains(active));
      setCompact(media.matches);
      if (media.matches && wasInTools) setToolsOpen(true);
      if (media.matches && wasInCountries) setCountryOpen(true);
    };
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, [toolsId, countryId]);
  useEffect(() => {
    if (linksOpen && !bulkDialog.current?.open) bulkDialog.current?.showModal();
  }, [linksOpen]);
  useEffect(() => {
    const node = sticky.current;
    const container = page.current;
    if (!node || !container) return;
    const update = () => container.style.setProperty('--album-sticky-height', `${Math.ceil(node.getBoundingClientRect().height)}px`);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update); observer.observe(node);
    return () => observer.disconnect();
  }, [countries.length]);
  useEffect(() => {
    if (!target) return;
    const frame = requestAnimationFrame(() => document.getElementById(`serie-${target}`)?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(frame);
  }, [target, countries]);
  useEffect(() => {
    if (!gapFocus || searching || ownedOnly) return;
    const frame = requestAnimationFrame(() => {
      const slot = document.getElementById(gapFocus.id);
      if (slot) { slot.focus({ preventScroll: true }); slot.scrollIntoView({ block: 'start' }); }
      setGapFocus(undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [gapFocus, filtered, searching, ownedOnly]);
  function revealGap(series: Series, value?: string) {
    if (!value) return;
    if (searching || ownedOnly) updateFilters({ suche: '', ansicht: '' });
    setGapFocus({ id: slotId(series.id, value) });
  }
  function shortcuts(event: KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!(event.target instanceof HTMLElement) || !event.currentTarget.contains(event.target) || document.querySelector('dialog[open]')) return;
    const editable = event.target.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]');
    if (event.key === 'Escape' && (!editable || event.target === searchInput.current)) {
      const desktopIndexFocused = !compact && desktopCountry && document.getElementById(countryId)?.contains(event.target);
      if (!search && !toolsOpen && !countryOpen && !desktopIndexFocused) return;
      event.preventDefault(); if (search) updateFilters({ suche: '' }, true);
      if (window.matchMedia(toolbarMedia).matches && (toolsOpen || countryOpen)) {
        (toolsOpen ? toolsTrigger : countryTrigger).current?.focus();
      }
      if (desktopIndexFocused) { setDesktopCountry(false); requestAnimationFrame(() => countryTrigger.current?.focus()); }
      setToolsOpen(false); setCountryOpen(false);
      return;
    }
    if (editable || compact || window.matchMedia('(hover: none)').matches || !countries.length) return;
    switch (event.key.toLowerCase()) {
      case '/':
        event.preventDefault(); setToolsOpen(true); requestAnimationFrame(() => searchInput.current?.focus()); break;
      case 'f':
        event.preventDefault();
        setDesktopCountry(value => !value);
        requestAnimationFrame(() => {
          if (desktopCountry) countryTrigger.current?.focus();
          else document.getElementById(countryId)?.querySelector('button')?.focus();
        });
        break;
      case 'r': if (canReset) { event.preventDefault(); resetFilters(); } break;
    }
  }
  async function setup() {
    setBusy(true); setSetupError(false);
    try { await startEmpty(); } catch { setSetupError(true); } finally { setBusy(false); }
  }

  return <>
    <div ref={page} onKeyDown={shortcuts} className="album-page">
      <div className="collection-toolbar">
        <div className="collection-heading">
          <h2>{viewer ? 'Sammlung' : 'Meine Sammlung'}</h2>
          <p>{totals.copies} {totals.copies === 1 ? 'Schein' : 'Scheine'}{totals.total ? ` · ${totals.owned} / ${totals.total} im Sammelziel` : ''}</p>
        </div>
        <AlbumActions label="Aktionen für diese Sammlung">
          {!viewer && <><Link className="album-control" to="/sammlung/ansichten">Suchen &amp; verwalten</Link>
            <Link className="album-control" to="/motive">Motive entdecken</Link></>}
          <span title={resultCount ? undefined : 'In der aktuellen Auswahl ist kein Schein vorhanden.'}>
            <button className="album-control" type="button" disabled={!resultCount} onClick={openRandom}>
              <Icon name="banknote" size={17} /> Zufallsfund
            </button>
          </span>
          <AlbumPrint countries={filtered} filterLabels={chips.map(chip => chip.label)} photoRefs={photoRefs} viewer={viewer?.owner} />
          {!viewer && (availableMissing.length > 0 || selectionMode) && <button className="album-control album-select-mode" type="button"
            aria-pressed={selectionMode} onClick={() => setSelection(!selectionMode)}>{selectionMode ? 'Auswahl beenden' : 'Auswählen'}</button>}
        </AlbumActions>
      </div>
      {!viewer && device && (device.offline || device.draftCount > 0) && <div className="offline-status album-offline" role="status">
        <span>{device.offline ? 'Offline – vorgemerkte Scheine werden später synchronisiert.' : device.syncIssue ? 'Synchronisierung offen' : 'Wird synchronisiert'}</span>
        <Link to="/profil?bereich=warteschlange">{device.draftCount ? `${device.draftCount} in der ` : ''}Warteschlange</Link>
      </div>}
      {!countries.length ? <section className="panel empty-state">
        <span className="empty-icon"><Icon name="album" size={30} /></span>
        <h2>{viewer ? 'Noch keine Banknoten' : 'Dein Album ist noch leer'}</h2>
        <p>{viewer ? 'In dieser Sammlung sind noch keine Banknoten.' : 'Füge deinen ersten Schein hinzu oder lege die Nennwerte fest, die du sammeln möchtest.'}</p>
        {!viewer && <div className="album-empty-actions">
          <Link className="album-control is-primary" to="/neu">Ersten Schein hinzufügen</Link>
          {!device?.offline && <Link className="album-control" to="/serie/neu">Sammelziel anlegen</Link>}
          <Link className="album-control" to="/katalog">Weltkatalog</Link>
          {!onboarded && !device?.offline && <button type="button" className="album-control" disabled={busy}
            data-app-update-block={busy ? true : undefined} onClick={() => void setup()}>Leer starten</button>}
          {onboarded && <Link className="album-control" to="/backup">Backup importieren</Link>}
        </div>}
        {setupError && <p role="alert">Das Album konnte nicht eingerichtet werden. Versuch es erneut.</p>}
      </section> : <div className={`album-layout${desktopCountry ? '' : ' album-index-collapsed'}`}>
        <div className="album-filters">
          <button ref={countryTrigger} type="button" className="album-control album-country-trigger" aria-controls={countryId}
            aria-expanded={compact ? countryOpen : desktopCountry}
            onClick={() => {
              if (window.matchMedia(toolbarMedia).matches) setCountryOpen(value => !value);
              else { setDesktopCountry(true); requestAnimationFrame(() => document.getElementById(countryId)?.querySelector('button')?.focus()); }
            }}><Icon name="arrow" size={15} /> Länder {activeCountry ? `· ${activeCountry}` : ''}</button>
          <div className={`album-index-content${countryOpen ? ' is-mobile-open' : ''}`} id={countryId}>
            <CountryIndex countries={countries} letter={letter} country={country || (territory && relevant.length === 1 ? relevant[0].key : territory)}
              selectLetter={value => updateFilters({ az: value, land: '', gebiet: '' })}
              selectCountry={value => { updateFilters({ land: value === country ? '' : value, gebiet: '' });
                if (window.matchMedia(toolbarMedia).matches) { setCountryOpen(false); countryTrigger.current?.focus(); }
              }} />
          </div>
        </div>
        <div className="album-content">
          <div className={`album-sticky${toolsOpen ? ' is-open' : ''}`} ref={sticky}>
            <button ref={toolsTrigger} className="album-control album-tools-trigger" type="button" aria-controls={toolsId}
              aria-expanded={toolsOpen} onClick={() => setToolsOpen(value => !value)}>Filter{hasFilters && <span className="album-filter-badge">{chips.length}</span>}<Icon name="arrow" size={15} /></button>
            <div className="album-tools-content" id={toolsId}>
              <label className="search-field album-search"><Icon name="search" size={19} />
                <input ref={searchInput} type="search" aria-label="Banknoten durchsuchen" value={search} placeholder="Scheine durchsuchen"
                  onChange={event => updateFilters({ suche: event.target.value }, true)} />
              </label>
              <div className="album-tool-controls">
                <button className="album-control" type="button" aria-pressed={ownedOnly}
                  onClick={() => updateFilters({ ansicht: ownedOnly ? '' : 'vorhanden' })}>Nur vorhandene Scheine</button>
                <button ref={incompleteTrigger} className="album-control" type="button" aria-pressed={incomplete}
                  onClick={() => updateFilters({ luecken: incomplete ? '' : 'ja' })}>Nur unvollständige Serien</button>
                <label className="album-sort"><span>Sortierung</span><select aria-label="Serien sortieren" value={order}
                  onChange={event => updateFilters({ sort: event.target.value === 'standard' ? '' : event.target.value })}>
                  <option value="standard">Standard</option><option value="fortschritt">Fortschritt</option>
                  <option value="luecken">Lücken</option><option value="name">Name</option>
                </select></label>
              </div>
              <p className="album-shortcuts"><kbd>/</kbd> Suche <kbd>F</kbd> Länder <kbd>Esc</kbd> Schließen <kbd>R</kbd> Zurücksetzen</p>
            </div>
            {(hasFilters || canReset) && <div className="album-filter-tokens" aria-label="Aktive Filter">
              {chips.map(chip => <button key={chip.key} className="album-control album-filter-token" type="button"
                onClick={() => { updateFilters({ [chip.key]: '' });
                  if (window.matchMedia(toolbarMedia).matches && !toolsOpen) toolsTrigger.current?.focus(); else searchInput.current?.focus();
                }} aria-label={`Filter ${chip.label} entfernen`}><span>{chip.label}</span><span aria-hidden="true">×</span></button>)}
              <button className="album-control album-reset" type="button" onClick={resetFilters}>Filter zurücksetzen</button>
            </div>}
            {selectionMode && !viewer && <div className="album-bulk-strip">
              <span>{selectedMissing.length} ausgewählt</span><button className="album-control" type="button" disabled={!selectedMissing.length}
                onClick={() => setLinksOpen(true)}>Links öffnen</button>
            </div>}
          </div>
          {searching && <p role="status" className="result-caption">{resultCount} {resultCount === 1 ? 'Schein gefunden' : 'Scheine gefunden'} · Fehlende Nennwerte ausgeblendet</p>}
          {!filtered.length && <section className="panel empty-state">
            <h2>{searching ? 'Keine passenden Scheine' : 'Keine passenden Serien'}</h2>
            <p>{searching ? 'Versuche einen anderen Suchbegriff oder setze die Filter zurück.' : 'Mit dieser Filterkombination gibt es nichts anzuzeigen.'}</p>
            {canReset && <button className="album-control is-primary" type="button" onClick={resetFilters}>Filter zurücksetzen</button>}
          </section>}
          {filtered.map(row => <section className="country-section" key={row.key}>
            <h2 className="country-title"><CountryFlag country={row.label} /><button type="button" className="country-facts-trigger"
              aria-haspopup="dialog" aria-label={`Länderinfo: ${row.label}`} onClick={() => setInfoCountry(row.label)}>{row.label}</button></h2>
            {row.currencies.map(currency => <section className="currency-section" key={currency.key}>
              <h3>{currency.label}</h3>
              {currency.series.map(group => {
                const { series, metrics, owned, missing } = group;
                const unassigned = isUnassigned(series);
                const reference = unassigned ? undefined : referenceForSeries(series);
                const gap = metrics.total - metrics.owned;
                const complete = metrics.total > 0 && gap === 0;
                const firstMissing = missing[0]?.[0] ?? (gap > 0 ? albumSlots(group).find(([, copies]) => !copies.length)?.[0] : undefined);
                return <section className={`panel series-panel${group.notes.length ? '' : ' album-empty-series'}`}
                  key={series.id} id={`serie-${series.id}`}>
                  <div className="series-header">
                    <div className="album-series-label">
                      <h4>{series.name}</h4>
                      {metrics.total > 0 ? <button type="button" className="album-progress" aria-pressed={incomplete}
                        aria-label={`${metrics.owned} von ${metrics.total} Nennwerten vorhanden – Filter nur unvollständige Serien`}
                        onClick={() => {
                          if (complete && !incomplete) (window.matchMedia(toolbarMedia).matches && !toolsOpen ? toolsTrigger : incompleteTrigger).current?.focus();
                          updateFilters({ luecken: incomplete ? '' : 'ja' });
                        }}><span>{metrics.owned}/{metrics.total}</span><span className="album-progress-track" aria-hidden="true">
                          <span style={{ width: `${metrics.owned / metrics.total * 100}%` }} /></span>
                      </button> : <span className="album-no-target">{unassigned ? 'Noch nicht einsortiert' : 'Kein Soll'}</span>}
                    </div>
                    {!viewer && <AlbumActions label={`Aktionen für ${series.name}`}>
                      {!unassigned && <Link className="album-control" to={`/serie/${encodeURIComponent(series.id)}`}>Serie bearbeiten</Link>}
                      <Link className="album-control" to={newNote(series.id)}><Icon name="plus" size={15} /> Schein</Link>
                    </AlbumActions>}
                  </div>
                  {(metrics.total > 0 || (!unassigned && (reference || series.archive?.baseline?.length))) && <div className="album-series-meta">
                    {metrics.total > 0 && <div className="album-gap-status">
                      {complete ? <span><Icon name="check" size={15} /> Vollständig</span>
                        : <button className="album-control" type="button" onClick={() => revealGap(series, firstMissing)}>{gap} von {metrics.total} fehlen <span aria-hidden="true">↘</span></button>}
                    </div>}
                    {!unassigned && <SeriesReference reference={reference} baseline={series.archive?.baseline} />}
                  </div>}
                  {owned.length > 0 || missing.length > 0 ? <div className="album-series-slots"><div className="note-grid">
                    {owned.map(note => <NoteCard key={note.id} note={note} currency={series.currency}
                      open={() => setVitrine({ seriesId: series.id, startId: note.id })} />)}
                    {missing.length > 0 && <div className="album-missing-grid">{missing.map(([value]) => {
                      const id = slotId(series.id, value);
                      return <div className="album-slot-wrap" key={value}>
                        {selectionMode && !viewer && <label className="album-missing-select" title="Für die Linkliste markieren">
                          <input type="checkbox" checked={selected.has(id)} onChange={event => toggleSlot(id, event.target.checked)}
                            aria-label={`Nennwert ${formatDenomination(value)} aus ${series.name} auswählen`} />
                        </label>}
                        <MissingCard series={series} value={value} readOnly={Boolean(viewer)} showCatalog={(item, amount) => setCatalogSlot({ series: item, value: amount })} />
                      </div>;
                    })}</div>}
                  </div></div> : <p className="series-empty">Noch keine Scheine.</p>}
                </section>;
              })}
            </section>)}
          </section>)}
        </div>
      </div>}
    </div>
    {infoCountry && <CountryFactsDialog country={infoCountry} close={() => setInfoCountry(undefined)} />}
    {catalogSlot && !viewer && <SlotCatalog slot={catalogSlot} close={() => setCatalogSlot(undefined)} />}
    {linksOpen && !viewer && <dialog className="album-slot-dialog" ref={bulkDialog} aria-labelledby={bulkId} onClose={() => setLinksOpen(false)}>
      <h2 id={bulkId}>Ausgewählte Nennwerte</h2>
      <p>Jeder Link öffnet ein vorausgefülltes Formular in einem neuen Tab. Es wird noch nichts gespeichert.</p>
      <ul className="album-bulk-links">{selectedMissing.map(item => <li key={item.id}>
        <Link className="album-control" to={newNote(item.series.id, item.value)} target="_blank" rel="noopener noreferrer">
          <Icon name="plus" size={15} /> {formatDenomination(item.value)} · {item.series.currency} · {item.series.name}
        </Link>
      </li>)}</ul>
      <button className="album-control" type="button" onClick={() => bulkDialog.current?.close()}>Schließen</button>
    </dialog>}
    <CollectionPoster entries={poster} open={(entry, startSide) => setVitrine({ seriesId: entry.series.id, startId: entry.note.id, startSide, wall: true })} />
    {vitrine && vitrineSeries && vitrineNotes.some(note => note.id === vitrine.startId) && <Vitrine series={vitrineSeries}
      notes={vitrineNotes} startId={vitrine.startId} startSide={vitrine.startSide} close={() => setVitrine(null)} />}
  </>;
}
