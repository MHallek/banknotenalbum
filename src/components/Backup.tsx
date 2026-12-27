import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { BACKUP_LIMIT_MIB, downloadBackup, encodeBackup, readBackupFile } from '../lib/backup';
import { errorText, readSnapshot, replaceSnapshot } from '../lib/db';
import { sides } from '../lib/model';
import type { Snapshot } from '../lib/model';
import { ErrorMessage, Icon, PageTitle } from './ui';

export function Backup() {
  const [pending, setPending] = useState<{ snapshot: Snapshot; name: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function action(task: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await task(); } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setPending(undefined);
    await action(async () => setPending({ name: file.name, snapshot: await readBackupFile(file) }));
  }
  async function restore() {
    if (!pending) return;
    await action(async () => {
      await replaceSnapshot(pending.snapshot);
      setPending(undefined);
      setNotice('Backup wiederhergestellt. Dein Album ist jetzt auf dem Stand der Datei.');
    });
  }
  const photoCount = pending?.snapshot.photos.reduce((count, row) => count + sides.filter(side => row[side]).length, 0);
  return <>
    <PageTitle kicker="DATENSICHERUNG" title="Backup" description="Sichere deine Supabase-Sammlung inklusive Fotos als JSON-Datei. Frühere Banknotenalbum-Backups kannst du hier übernehmen." />
    <div className="fields-grid backup-grid">
      <section className="panel content-panel">
        <span className="empty-icon"><Icon name="download" /></span><h2>Backup exportieren</h2>
        <p>Eine Datei enthält alle Serien, Scheine und Fotos. Die Datei ist nicht verschlüsselt. Bewahre sie an einem sicheren Ort auf.</p>
        <button className="btn primary" type="button" disabled={busy} onClick={() => void action(async () => {
          downloadBackup(await encodeBackup(await readSnapshot()));
          setNotice('Download wurde gestartet.');
        })}><Icon name="download" size={18} /> JSON herunterladen</button>
      </section>
      <section className="panel content-panel">
        <span className="empty-icon"><Icon name="upload" /></span><h2>Backup importieren</h2>
        <p>Wähle ein Banknotenalbum-Backup (max. {BACKUP_LIMIT_MIB} MiB). Du siehst eine Vorschau, bevor die aktuelle Sammlung ersetzt wird.</p>
        <label className="btn secondary file-button"><Icon name="upload" size={18} /> JSON-Datei wählen
          <input type="file" className="sr-only" accept=".json,application/json" aria-label="JSON-Backup auswählen" disabled={busy} onChange={choose} />
        </label>
      </section>
    </div>
    {busy && <p className="inline-message" role="status">Datei wird verarbeitet …</p>}
    <ErrorMessage text={error} />
    {notice && <p className="inline-message" role="status">{notice}</p>}
    {pending && <section className="panel restore-panel" aria-labelledby="restore-title">
      <h2 id="restore-title">Supabase-Sammlung ersetzen?</h2>
      <p className="break-words">Datei: <strong>{pending.name}</strong></p>
      <p>{pending.snapshot.series.length} Serien · {pending.snapshot.notes.length} Scheine · {photoCount} Fotos</p>
      <p>Beim Wiederherstellen werden alle in deinem Supabase-Album gespeicherten Serien, Scheine und Fotos ersetzt. Exportiere sie vorher, wenn du sie behalten möchtest.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn danger solid" disabled={busy} onClick={() => void restore()}>Sammlung ersetzen</button>
        <button type="button" className="btn secondary" disabled={busy} onClick={() => setPending(undefined)}>Abbrechen</button>
      </div>
    </section>}
  </>;
}
