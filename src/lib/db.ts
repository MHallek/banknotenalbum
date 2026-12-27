import Dexie, { type Table } from 'dexie';
import starter from '../starter-data.json';
import { checkedIdentity, labelKey, seriesKey, sides } from './model.ts';
import type { Note, PhotoChanges, Photos, Series, SeriesIdentity, Snapshot } from './model.ts';

type Setting = { key: string; value: boolean };
class AlbumDB extends Dexie {
  declare series: Table<Series, string>;
  declare notes: Table<Note, string>;
  declare photos: Table<Photos, string>;
  declare settings: Table<Setting, string>;

  constructor() {
    // Auf github.io können mehrere Repos denselben Origin teilen: pro App-Pfad trennen.
    const path = new URL('.', document.baseURI).pathname;
    super(`banknotenalbum:${path}`);
    this.version(1).stores({
      series: 'id, &key',
      notes: 'id, seriesId',
      photos: 'noteId',
      settings: 'key',
    });
  }
}
export const db = new AlbumDB();
const onboarding = { key: 'onboarded', value: true };

export async function readAlbum() {
  return db.transaction('r', db.series, db.notes, db.settings, async () => {
    const [series, notes, setting] = await Promise.all([db.series.toArray(), db.notes.toArray(), db.settings.get(onboarding.key)]);
    return { series, notes, onboarded: setting?.value ?? false };
  });
}
export async function startEmpty() { await db.settings.put(onboarding); }
export async function loadStarterData() {
  await db.transaction('rw', db.series, db.settings, async () => {
    for (const value of starter) {
      const key = seriesKey(value);
      if (!await db.series.where('key').equals(key).first()) await db.series.add({ ...value, id: crypto.randomUUID(), key });
    }
    await db.settings.put(onboarding);
  });
}

// Bestehende Schreibweisen in der Hierarchie wiederverwenden, ohne eine Länderliste vorzuschreiben.
async function canonicalIdentity(input: SeriesIdentity, omitId?: string) {
  const identity = checkedIdentity(input);
  const rows = (await db.series.toArray()).filter(row => row.id !== omitId);
  const country = rows.find(row => labelKey(row.country) === labelKey(identity.country));
  const currency = rows.find(row => labelKey(row.country) === labelKey(identity.country)
    && labelKey(row.currency) === labelKey(identity.currency));
  return { ...identity, country: country?.country ?? identity.country, currency: currency?.currency ?? identity.currency };
}

export async function saveSeries(input: SeriesIdentity, expected: string[], id?: string) {
  return db.transaction('rw', db.series, db.settings, async () => {
    if (id && !await db.series.get(id)) throw new Error('Diese Serie ist nicht mehr vorhanden.');
    const identity = await canonicalIdentity(input, id);
    const key = seriesKey(identity);
    const existing = await db.series.where('key').equals(key).first();
    if (existing && existing.id !== id) throw new Error('Diese Serie gibt es bereits. Wähle im Album „Serie bearbeiten“.');
    const row = { ...identity, expected, id: id ?? crypto.randomUUID(), key };
    await db.series.put(row);
    await db.settings.put(onboarding);
    return row.id;
  });
}
export async function deleteSeries(id: string) {
  await db.transaction('rw', db.series, db.notes, async () => {
    if (await db.notes.where('seriesId').equals(id).count()) {
      throw new Error('Diese Serie enthält noch Scheine. Verschiebe oder lösche sie zuerst.');
    }
    await db.series.delete(id);
  });
}

export async function saveNote(input: SeriesIdentity, fields: Omit<Note, 'id' | 'seriesId'>, changes: PhotoChanges, id?: string) {
  return db.transaction('rw', [db.series, db.notes, db.photos, db.settings], async () => {
    if (id && !await db.notes.get(id)) throw new Error('Dieser Schein ist nicht mehr vorhanden.');
    const identity = await canonicalIdentity(input);
    const key = seriesKey(identity);
    let series = await db.series.where('key').equals(key).first();
    if (!series) {
      series = { ...identity, key, expected: [], id: crypto.randomUUID() };
      await db.series.add(series);
    }
    const noteId = id ?? crypto.randomUUID();
    await db.notes.put({ ...fields, id: noteId, seriesId: series.id });
    if (sides.some(side => changes[side] !== undefined)) {
      const photos: Photos = (await db.photos.get(noteId)) ?? { noteId };
      for (const side of sides) {
        const change = changes[side];
        if (change === null) delete photos[side];
        else if (change) photos[side] = change;
      }
      if (photos.front || photos.back) await db.photos.put(photos);
      else await db.photos.delete(noteId);
    }
    await db.settings.put(onboarding);
    return series.id;
  });
}
export async function deleteNote(id: string) {
  await db.transaction('rw', db.notes, db.photos, async () => {
    await db.photos.delete(id);
    await db.notes.delete(id);
  });
}

export async function readSnapshot(): Promise<Snapshot> {
  return db.transaction('r', db.series, db.notes, db.photos, async () => {
    const [series, notes, photos] = await Promise.all([db.series.toArray(), db.notes.toArray(), db.photos.toArray()]);
    return { series, notes, photos };
  });
}
export async function replaceSnapshot(snapshot: Snapshot) {
  await db.transaction('rw', [db.series, db.notes, db.photos, db.settings], async () => {
    await db.photos.clear();
    await db.notes.clear();
    await db.series.clear();
    await db.series.bulkAdd(snapshot.series);
    await db.notes.bulkAdd(snapshot.notes);
    await db.photos.bulkAdd(snapshot.photos);
    await db.settings.put(onboarding);
  });
}
export function errorText(error: unknown) {
  if (error instanceof Error) {
    if (error.name === 'QuotaExceededError') return 'Der Browserspeicher ist voll. Erstelle nach Möglichkeit ein Backup und schaffe dort Platz.';
    if (error.name === 'MissingAPIError' || error.name === 'DatabaseClosedError') return 'Der lokale Browserspeicher ist nicht verfügbar. Prüfe die Browsereinstellungen.';
    return error.message;
  }
  return 'Die Aktion war nicht möglich.';
}
