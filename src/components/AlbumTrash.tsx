import { useState } from 'react';
import { errorText, workshopAction } from '../lib/db';
import type { AlbumData } from '../lib/db';
import { formatDenomination } from '../lib/model';
import { ErrorMessage } from './ui';
import './NoteDetails.css';

export function AlbumTrash({ data, offline }: { data: AlbumData; offline: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const series = new Map(data.series.map(s => [s.id, s]));
  async function act(action: 'restore' | 'purge', id: string) {
    if (busy || offline || (action === 'purge' && !window.confirm('Diesen Schein samt Fotos endgültig löschen?'))) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await workshopAction(action, [id], data.revision);
      setNotice(action === 'restore' ? 'Schein wiederhergestellt.' : 'Schein endgültig gelöscht.');
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  return <section className="panel content-panel note-details album-trash" aria-labelledby="album-trash-title" data-app-update-block={busy ? true : undefined}>
    <h1 id="album-trash-title" className="album-trash-title">Papierkorb{data.trash.length > 0 ? ` · ${data.trash.length}` : ''}</h1>
    {offline ? <p>Verbinde dich mit dem Internet, um den Papierkorb zu verwalten.</p> : data.trash.length === 0 ? <p>Der Papierkorb ist leer.</p> : <ul>
      {data.trash.map(note => { const group = series.get(note.seriesId); return <li key={note.id}>
        <div><strong>{formatDenomination(note.denomination)} {group?.currency}</strong><small>{[group?.country, group?.name, note.year].filter(Boolean).join(' · ')}</small></div>
        <div className="album-trash-actions"><button type="button" className="btn secondary compact" disabled={busy} onClick={() => void act('restore', note.id)}>Wiederherstellen</button>
          <button type="button" className="btn danger compact" disabled={busy} onClick={() => void act('purge', note.id)}>Endgültig löschen</button></div>
      </li>; })}
    </ul>}
    <ErrorMessage text={error} />{notice && <p role="status">{notice}</p>}
  </section>;
}
