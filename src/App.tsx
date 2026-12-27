import { Component, useEffect, useMemo } from 'react';
import type { ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, NavLink, Route, Routes, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { Album } from './components/Album';
import { Backup } from './components/Backup';
import { NoteForm } from './components/NoteForm';
import { SeriesForm } from './components/SeriesForm';
import { Statistics } from './components/Statistics';
import { BackLink, Icon, PageTitle } from './components/ui';
import { errorText, readAlbum } from './lib/db';
import { groupCollection } from './lib/model';
import type { Note, Series } from './lib/model';
import { useOffline } from './lib/useOffline';

function MissingPage({ title = 'Seite nicht gefunden' }: { title?: string }) {
  return <><BackLink /><PageTitle kicker="BANKNOTENALBUM" title={title} description="Vielleicht wurde der Eintrag gelöscht oder der Link gehört zu einem anderen Gerät." /></>;
}
function NewNote({ series }: { series: Series[] }) {
  const [params] = useSearchParams();
  const initialSeries = series.find(row => row.id === params.get('serie'));
  const candidate = params.get('nennwert') ?? '';
  const preset = initialSeries?.expected.includes(candidate) ? candidate : '';
  return <NoteForm key={`${initialSeries?.id ?? 'new'}:${preset}`} series={series} initialSeries={initialSeries} preset={preset} />;
}
function EditNote({ series, notes }: { series: Series[]; notes: Note[] }) {
  const { id } = useParams();
  const note = notes.find(row => row.id === id);
  const initialSeries = series.find(row => row.id === note?.seriesId);
  return note && initialSeries ? <NoteForm key={note.id} note={note} series={series} initialSeries={initialSeries} /> : <MissingPage title="Schein nicht gefunden" />;
}
function EditSeries({ series }: { series: Series[] }) {
  const { id } = useParams();
  const row = series.find(item => item.id === id);
  return row ? <SeriesForm key={row.id} series={series} existing={row} /> : <MissingPage title="Serie nicht gefunden" />;
}

const offlineLabels = { starting: 'Offline-Modus wird vorbereitet', ready: 'Offline bereit', update: 'Update verfügbar', failed: 'Offline-Modus nicht verfügbar', dev: 'Entwicklungsmodus' };
export function App() {
  const data = useLiveQuery(readAlbum);
  const groups = useMemo(() => data ? groupCollection(data.series, data.notes) : [], [data]);
  const offline = useOffline();
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return <div className="app-shell">
    <header className="topbar"><div className="shell-width topbar-body">
      <Link to="/" className="brand"><span className="brand-icon"><Icon name="album" size={21} /></span> Banknotenalbum</Link>
      <nav aria-label="Hauptnavigation">
        <NavLink to="/" end>Album</NavLink><NavLink to="/statistik">Statistik</NavLink><NavLink to="/backup">Backup</NavLink>
      </nav>
      <span className="offline-status" role="status"><span className={`status-dot ${offline}`} />{offlineLabels[offline]}</span>
    </div></header>
    <main className="shell-width app-main">
      {offline === 'update' && <p className="inline-message">Ein Update ist bereit. Speichere deine Änderungen, schließe alle App-Fenster und öffne das Album erneut.</p>}
      {!data ? <p role="status" className="panel content-panel">Dein Album wird geöffnet …</p> : <Routes>
        <Route path="/" element={<Album countries={groups} onboarded={data.onboarded} />} />
        <Route path="/neu" element={<NewNote series={data.series} />} />
        <Route path="/schein/:id" element={<EditNote series={data.series} notes={data.notes} />} />
        <Route path="/serie/neu" element={<SeriesForm series={data.series} />} />
        <Route path="/serie/:id" element={<EditSeries series={data.series} />} />
        <Route path="/statistik" element={<Statistics countries={groups} />} />
        <Route path="/backup" element={<Backup />} />
        <Route path="*" element={<MissingPage />} />
      </Routes>}
    </main>
    <footer className="shell-width footer"><span>Deine Sammlung bleibt in diesem Browser.</span><Link to="/backup">Backup sichern</Link></footer>
  </div>;
}

export class StorageBoundary extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: '' };
  static getDerivedStateFromError(error: unknown) { return { error: errorText(error) }; }
  render() {
    if (this.state.error) return <main className="shell-width app-main"><PageTitle kicker="LOKALER SPEICHER" title="Album konnte nicht geöffnet werden" description="Prüfe, ob dein Browser lokalen Speicher für diese Website erlaubt." /><p role="alert" className="error-message">{this.state.error}</p><button className="btn secondary" onClick={() => window.location.reload()}>Erneut versuchen</button></main>;
    return this.props.children;
  }
}
