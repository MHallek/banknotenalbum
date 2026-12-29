import { useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { catalogMotif } from '../lib/catalogMotifs';
import { makeExhibits, sideLabel, themeCounts, themes } from '../lib/motifs';
import { indexMotifs, searchMotifs } from '../lib/motif-search';
import './Motivsuche.css';
import type { Match, MotifSide } from '../lib/motifs';
import { formatDenomination, labelKey } from '../lib/model';
import type { Note, Series, Side } from '../lib/model';
import { useAlbumViewer, usePhotos, useThumbnail } from '../lib/usePhotos';
import { Icon, PhotoImage } from './ui';
import { Vitrine } from './Vitrine';
import './Motivwelten.css';

const paths = {
  technik: 'M8 8h8v8H8zM10 3v5m4-5v5m-4 8v5m4-5v5M3 10h5m-5 4h5m8-4h5m-5 4h5M11 11h2v2h-2z',
  alle: 'M4 8.5 12 4l8 4.5-8 4.5-8-4.5Zm0 4 8 4.5 8-4.5m-16 4 8 4.5 8-4.5',
  tiere: 'M6 11c-3 .2-3-5-1-5 2 0 3 5 1 5Zm5-2c-2.8 0-2.8-5 0-5 2 0 2.7 5 0 5Zm5 1c-2.4 0-2-5 0-5 3 0 3 5 0 5Zm3 4c-2 0 0-5 2-4 2 1 0 4-2 4ZM6 17c0-2 3-6 6-6s6 4 6 6c0 2-2 3-4 2l-2-1-2 1c-2 1-4 0-4-2Z',
  natur: 'm2 19 6.5-10 4 6 3.2-4.7L22 19H2Zm13-11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  menschen: 'M8 20v-2c0-2 1.7-4 4-4s4 2 4 4v2M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 20v-3c0-1 .8-2 2-2m14 5v-3c0-1-.8-2-2-2',
  architektur: 'M3 20h18m-17 0V9m16 0v11M4 10h16m-13 9v-3a5 5 0 0 1 10 0v3M2 9l10-5 10 5',
  unterwegs: 'M12 3v11m0-10 7 9h-7m-1-7-5 7h5M3 16h18l-3 4H6l-3-4Z',
  kultur: 'M9 17V6l11-2v11M9 8l11-2M9 17a3 2 0 1 1-6 0 3 2 0 0 1 6 0Zm11-2a3 2 0 1 1-6 0 3 2 0 0 1 6 0Z',
  symbole: 'M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3m-7 0 4 4-4 4-4-4 4-4Z',
  weitere: 'M5 12h.01m7 0h.01m7 0h.01',
  offen: 'M5 5h14v14H5zM9 16l3-3 3 3m-5-7h.01',
} as const;
export function MotifMark({ name = 'symbole', size = 22 }: { name?: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === 'weitere' ? 3 : 1.6}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}
const engravings = Array.from({ length: 12 }, (_, i) => Array.from({ length: 361 }, (__, j) => {
  const angle = (j / 360) * 2 * Math.PI;
  const radius = 91 + i * 4.1 + 15 * Math.cos(12 * angle + i * .20) + 4 * Math.sin(6 * angle);
  return `${j ? 'L' : 'M'}${(180 + radius * Math.cos(angle)).toFixed(1)},${(180 + radius * Math.sin(angle)).toFixed(1)}`;
}).join(' ') + ' Z');
function Engraving() {
  return <svg className="mw-engraving" viewBox="0 0 360 360" fill="none" aria-hidden="true">
    <circle cx="180" cy="180" r="159" strokeDasharray="1 5" /><circle cx="180" cy="180" r="169" />
    <circle cx="180" cy="180" r="75" /><circle cx="180" cy="180" r="70" strokeDasharray="1 4" />
    {engravings.map((line, i) => <path key={i} d={line} />)}
  </svg>;
}
const exhibitLabel = (n: Match) => `${formatDenomination(n.note.denomination)} ${n.series.currency}`;
const info = (n: Match) => [n.series.country, n.note.year].filter(Boolean).join(' · ');
const countLabel = (n: number) => `${n} ${n === 1 ? 'Schein' : 'Scheine'}`;

function Artwork({ blob, side, status }: { blob?: Blob; side: Side; status: string }) {
  return <span className={`mw-artwork${blob ? ' has-photo' : ''}`}>
    {blob ? <PhotoImage blob={blob} alt={sideLabel[side]} /> : <span className="mw-print-placeholder">
      <MotifMark name="symbole" size={29} /><span>{status}</span>
    </span>}
  </span>;
}
function motifShown(item: Match, photos: ReturnType<typeof usePhotos>['photos']): MotifSide | undefined {
  return item.matches.find(match => photos?.[match.side]) ?? item.matches[0];
}
function photoStatus(photos: ReturnType<typeof usePhotos>['photos'], err: string, side: Side) {
  if (err) return 'Foto nicht geladen';
  if (photos === undefined) return 'Foto wird geladen …';
  return side === 'back' ? 'Kein Foto der Rückseite' : 'Kein Foto der Vorderseite';
}
function MotifSource({ motif }: { motif?: MotifSide }) {
  if (!motif?.source) return null;
  return <a className="mw-source" target="_blank" rel="noopener noreferrer" href={motif.source.url}
    aria-label={`Katalogquelle: ${motif.source.name} (neuer Tab)`}>Katalogquelle <span aria-hidden="true">↗</span></a>;
}
type Open = (item: Match, side: Side | undefined, trigger: HTMLElement) => void;
function Spotlight({ item, label, open }: { item: Match; label: string; open: Open }) {
  const { photos, error, retry } = usePhotos(item.note.id);
  const motif = motifShown(item, photos);
  const side = motif?.side ?? (photos?.front || !photos?.back ? 'front' : 'back');
  return <section className="mw-spotlight" aria-label="Ausstellungsstück">
    <Engraving />
    <div className="mw-caption">
      <p className="mw-overline"><span aria-hidden="true" /> Im Rampenlicht</p>
      <h2>{exhibitLabel(item)}</h2>
      <p className="mw-meta">{info(item)}<span className="mw-meta-dot" aria-hidden="true"> · </span>{item.series.name}</p>
      <p className="mw-motif-text">{motif?.text ?? 'Für diesen Schein ist noch kein Motiv hinterlegt.'}</p>
      <div className="mw-spot-actions">
        <button type="button" className="mw-open" aria-haspopup="dialog" onClick={event => open(item, motif?.side, event.currentTarget)}>
          In die Vitrine <Icon name="arrow" size={17} />
        </button>
      </div>
      <MotifSource motif={motif} />
      {error && <button type="button" className="mw-shuffle" onClick={retry}>Foto erneut laden</button>}
    </div>
    <div className="mw-stage">
      <button type="button" className="mw-stage-image" aria-label={`${exhibitLabel(item)}, ${sideLabel[side]} in der Vitrine öffnen`} aria-haspopup="dialog"
        onClick={event => open(item, motif?.side, event.currentTarget)}>
        <Artwork blob={photos?.[side]} side={side} status={photoStatus(photos, error, side)} />
      </button>
      <p className="mw-stage-label"><span>{sideLabel[side]}</span><span>{label}</span></p>
    </div>
  </section>;
}
function GalleryCard({ item, open }: { item: Match; open: Open }) {
  const { ref, visible } = useThumbnail();
  const { photos, error } = usePhotos(visible ? item.note.id : undefined);
  const motif = motifShown(item, photos);
  const side = motif?.side ?? (photos?.front || !photos?.back ? 'front' : 'back');
  return <article className="mw-card">
    <button ref={ref} type="button" className="mw-card-open" aria-haspopup="dialog"
      aria-label={`${exhibitLabel(item)}, ${info(item)}, ${sideLabel[side]} in der Vitrine öffnen`}
      onClick={event => open(item, motif?.side, event.currentTarget)}>
      <span className="mw-card-image"><Artwork blob={photos?.[side]} side={side} status={photoStatus(photos, error, side)} />
        <span className="mw-card-side">{sideLabel[side]}{item.matches.length > 1 ? ' · Motiv beidseitig' : ''}</span></span>
      <span className="mw-card-body"><span><strong>{exhibitLabel(item)}</strong><small>{info(item)}</small></span><Icon name="arrow" size={17} /></span>
      {motif && <span className="mw-card-motif">{motif.text}</span>}
      {!motif && <span className="mw-card-motif">Noch keine Motivangabe</span>}
    </button>
    <MotifSource motif={motif} />
  </article>;
}
const PER_PAGE = 12;
export function Motivwelten({ series, notes }: { series: Series[]; notes: Note[] }) {
  const viewer = useAlbumViewer();
  const [params, setParams] = useSearchParams();
  const theme = themes.find(item => item.id === params.get('thema'));
  const query = (params.get('suche') ?? '').slice(0, 120);
  const selection = theme?.id ?? '';
  const tag = (params.get('tag') ?? '').slice(0,40);
  const tags = useMemo(() => [...new Map(notes.flatMap(n => (n.tags ?? []).map(t => [labelKey(t), t] as const))).values()].sort((a,b) => a.localeCompare(b,'de')), [notes]);
  const exhibits = useMemo(() => makeExhibits(series, tag ? notes.filter(n => n.tags?.some(t => labelKey(t) === labelKey(tag))) : notes, catalogMotif), [series, notes, tag]);
  const counts = useMemo(() => themeCounts(exhibits), [exhibits]);

  const annotated = exhibits.length - (counts.get('offen') ?? 0);
  const displayTheme = theme ?? (annotated ? undefined : themes.find(item => item.id === 'offen'));
  const searchIndex = useMemo(() => indexMotifs(exhibits), [exhibits]);
  const effectiveTheme = query.trim() && !theme ? '' : displayTheme?.id ?? '';
  const { matches: show, similar, hint, suggestions = [] } = useMemo(() => searchMotifs(searchIndex, effectiveTheme, query), [searchIndex, effectiveTheme, query]);
  const [page, setPage] = useState<{ key: string; limit: number }>();
  const [expanded, setExpanded] = useState(false);
  const [active, setActive] = useState<{ id: string; side?: Side }>();
  const lastTrigger = useRef<HTMLElement>(null);
  const galleryRef = useRef<HTMLDivElement>(null);
  const key = `${selection}\u0000${query}\u0000${tag}`;
  const limit = page?.key === key ? page.limit : PER_PAGE;
  const feature = show[0];
  const gallery = show.filter(n => n.note.id !== feature?.note.id);
  const displayed = show.length ? show : suggestions;
  const activeItem = active && displayed.find(n => n.note.id === active.id);
  const color = displayTheme?.color ?? '#efc997';
  const entries = themes.filter(item => (counts.get(item.id) ?? 0) > 0 || item.id === selection);
  const quickLimit = annotated ? 2 : 3;
  const extra = entries.length > quickLimit;
  const teaserCount = entries.findIndex(item => item.id === displayTheme?.id) >= quickLimit ? quickLimit - 1 : quickLimit;

  function update(name: string, value: string, replace = false) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value); else next.delete(name);
    setParams(next, { replace });
  }
  const open: Open = (item, side, trigger) => { lastTrigger.current = trigger; setActive({ id: item.note.id, side }); };
  function close() {
    setActive(undefined);
    requestAnimationFrame(() => { if (lastTrigger.current?.isConnected) lastTrigger.current.focus({ preventScroll: true }); });
  }
  return <div className="mw" style={{ '--mw-accent': color } as CSSProperties}>
    <div className="mw-heading">
      <div><Link to={viewer?.path ?? '/'} className="mw-back"><Icon name="back" size={16} /> Meine Sammlung</Link>
        <h1>Motiv<span>welten</span><span className="mw-title-spark"><MotifMark name="symbole" size={31} /></span></h1>
        <p>Entdecke, was deine Scheine verbindet.</p>
      </div>
      {Boolean(exhibits.length) && <div className="mw-search-box">
        <div className="mw-search"><Icon name="search" size={19} />
          <input type="search" value={query} maxLength={120} aria-label="Motive und Scheine suchen" placeholder="Motiv, Land oder Druckjahr …"
            onChange={event => update('suche', event.target.value, true)} />
        </div>
      </div>}
    </div>
    {tags.length > 0 && <label className="mw-personal-tag">Meine Tags <select value={tags.find(t => labelKey(t) === labelKey(tag)) ?? ''} onChange={e => update('tag',e.target.value)}><option value="">Alle Tags</option>{tags.map(t => <option key={t}>{t}</option>)}</select>{tag && <button type="button" className="btn quiet compact" onClick={() => update('tag','')}>Tag zurücksetzen</button>}</label>}
    {exhibits.length ? <div className="mw-layout">
      <aside className="mw-rail" aria-label="Motivwelten filtern">
        <h2>Themen</h2>
        <div className={`mw-themes${expanded ? ' is-expanded' : ''}`} role="group" aria-label="Themen">
          {!!annotated && <button type="button" className="mw-theme" aria-pressed={!displayTheme} onClick={() => update('thema', '')}>
            <MotifMark name="alle" /><span>Alle Motive</span><small>{annotated}</small>
          </button>}
          {entries.map((item, index) => <button type="button" key={item.id}
            className={`mw-theme${index >= teaserCount && displayTheme?.id !== item.id ? ' mw-theme-overflow' : ''}`}
            style={{ '--mw-theme-color': item.color } as CSSProperties}
            aria-pressed={displayTheme?.id === item.id} onClick={() => update('thema', item.id)}>
            <MotifMark name={item.id} /><span>{item.label}</span><small>{counts.get(item.id) ?? 0}</small>
          </button>)}
          {extra && <button type="button" className="mw-theme mw-theme-toggle" aria-expanded={expanded}
            onClick={() => setExpanded(value => !value)}><MotifMark name="weitere" /><span>{expanded ? 'Weniger Themen' : 'Weitere Themen'}</span></button>}
        </div>
      </aside>
      <div className="mw-main">
        <div className="mw-results-head"><h2>{displayTheme?.label ?? 'Alle Motive'}</h2><span role="status">{countLabel(show.length)}</span></div>
        {similar && <p className="mw-search-feedback" role="status">Ähnliche Treffer · Schreibweise prüfen</p>}
        {feature ? <>
          <Spotlight item={feature} label={displayTheme?.label ?? 'Alle Motive'} open={open} />
          <span className="sr-only" aria-live="polite">Im Rampenlicht: {exhibitLabel(feature)} · {info(feature)}</span>
          {!viewer && displayTheme?.id === 'offen' && <p className="mw-add-motif">Ergänze ein Motiv im <Link to={`/schein/${encodeURIComponent(feature.note.id)}`}>Scheinformular</Link>, damit es hier einem Thema zugeordnet werden kann.</p>}
          {gallery.length > 0 && <section className="mw-gallery" aria-label="Weitere Scheine">
            <h3>Weitere Scheine</h3>
            <div className="mw-gallery-grid" ref={galleryRef}>{gallery.slice(0, limit).map(item => <GalleryCard key={item.note.id} item={item} open={open} />)}</div>
            {gallery.length > limit && <button type="button" className="mw-shuffle mw-load" onClick={() => {
              const nextIndex = limit;
              setPage({ key, limit: limit + PER_PAGE });
              requestAnimationFrame(() => galleryRef.current?.querySelectorAll<HTMLButtonElement>('.mw-card-open')[nextIndex]?.focus());
            }}>Mehr Scheine anzeigen <span>({gallery.length - limit})</span></button>}
          </section>}
        </> : <><div className="mw-empty"><MotifMark size={35} /><h3>Keine passenden Scheine</h3><p>{hint ?? (suggestions.length ? 'Zu deiner Suche gibt es keine Treffer. Darunter findest du verwandte Motive.' : (query.trim() ? "Die Suche nutzt Motivtexte und Katalogangaben. Reine Fotos ohne Motivangabe können nicht als Motivtreffer erscheinen." : 'Probiere ein anderes Thema oder kürze deine Suche.'))}</p>
          <button type="button" className="mw-shuffle" onClick={() => setParams(new URLSearchParams())}>Filter zurücksetzen</button>
        </div>
          {suggestions.length > 0 && <section className="mw-gallery" aria-label="Verwandte Motive">
            <h3>Verwandte Motive</h3>
            <div className="mw-gallery-grid">{suggestions.map(item => <GalleryCard key={item.note.id} item={item} open={open} />)}</div>
          </section>}
        </>}
      </div>
    </div> : <div className="mw-empty"><MotifMark size={38} /><h2>{tag ? `Keine Scheine mit „${tag}“` : viewer ? 'Noch keine Motive' : 'Platz für dein erstes Motiv'}</h2><p>{tag ? 'Wähle einen anderen Tag oder setze den Tagfilter zurück.' : viewer ? 'In dieser Sammlung sind noch keine Motive zu sehen.' : 'Lege einen Schein an und ergänze ein Motiv oder wähle eine Ausgabe aus dem Weltkatalog.'}</p>
      {!viewer && <Link to="/neu" className="mw-open">Schein hinzufügen <Icon name="arrow" size={17} /></Link>}
    </div>}
    {activeItem && <Vitrine series={activeItem.series} notes={displayed.filter(x => x.series.id === activeItem.series.id).map(x => x.note)}
      startId={activeItem.note.id} startSide={active?.side} close={close} />}
  </div>;
}
