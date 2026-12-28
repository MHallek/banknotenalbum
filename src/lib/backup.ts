import { PHOTO_MIME, STORED_PHOTO_LIMIT, verifyBackupPhoto } from './images.ts';
import {
  checkedIdentity, compareDecimals, decimal, MAX_EUR_CENTS, MAX_EXPECTED, NOTE_LIMIT, seriesKey, sides, TEXT_LIMIT,
} from './model.ts';
import type { Note, Photos, Series, SeriesArchive, Snapshot } from './model.ts';

export const BACKUP_LIMIT_MIB = 128;
export const BACKUP_LIMIT = BACKUP_LIMIT_MIB * 1024 * 1024;
const FORMAT = 'banknotenalbum';
const VERSION = 3;
const WEBP = `data:${PHOTO_MIME};base64,`;

type RecordValue = Record<string, unknown>;
function obj(value: unknown, label: string): RecordValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label}: ungültiger Eintrag.`);
  return value as RecordValue;
}
function list(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`${label}: Liste fehlt oder ist ungültig.`);
  return value;
}
function str(value: unknown, label: string, limit: number) {
  if (typeof value !== 'string' || value.length > limit || !value.trim()) throw new Error(`${label}: Text fehlt oder ist ungültig.`);
  return value;
}
function optionalText(value: unknown, label: string, limit: number) {
  return value === undefined ? undefined : str(value, label, limit);
}
function optionalTags(value: unknown) {
  if (value === undefined) return undefined;
  const values = list(value, 'Tags');
  if (values.length > 25) throw new Error('Maximal 25 Tags pro Schein.');
  return values.map(tag => str(tag, 'Tag', 40));
}
function optionalFavorite(value: unknown) {
  if (value === undefined || typeof value === 'boolean') return value;
  throw new Error('Ungültiger Favorit.');
}
function optionalGrade(value: unknown) {
  if (value === undefined || value === 'UNC') return value;
  throw new Error('Ungültiger Erhaltungsgrad.');
}
function optionalStamp(value: unknown) {
  if (value === undefined) return undefined;
  const stamp = str(value, 'Papierkorb-Datum', 48);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(stamp) || !Number.isFinite(Date.parse(stamp))) throw new Error('Ungültiges Papierkorb-Datum.');
  return new Date(stamp).toISOString();
}
function integer(value: unknown, label: string, min: number, max: number) {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new Error(`${label}: Zahl außerhalb des erlaubten Bereichs.`);
  return value;
}
function id(value: unknown, label: string) {
  const text = str(value, label, 80);
  if (!/^[a-zA-Z0-9_-]+$/.test(text)) throw new Error(`${label}: ungültige ID.`);
  return text;
}
function optionalDimension(value: unknown, label: string) {
  return value === undefined ? undefined : decimal(str(value, label, 24), label);
}
function addUnique(set: Set<string>, value: string, label: string) {
  if (set.has(value)) throw new Error(`${label}: doppelter Eintrag.`);
  set.add(value);
}

function decodePhoto(value: unknown): Blob | undefined {
  if (value === undefined) return undefined;
  const text = str(value, 'Foto', WEBP.length + Math.ceil(STORED_PHOTO_LIMIT / 3) * 4);
  if (!text.startsWith(WEBP)) throw new Error('Ein Foto liegt nicht als eingebettetes WebP vor.');
  const encoded = text.slice(WEBP.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) || encoded.length % 4 !== 0) throw new Error('Ein Foto enthält ungültige Base64-Daten.');
  const binary = atob(encoded);
  if (binary.length < 16 || binary.length > STORED_PHOTO_LIMIT || binary.slice(0, 4) !== 'RIFF' || binary.slice(8, 12) !== 'WEBP') {
    throw new Error('Ein WebP-Foto im Backup ist beschädigt oder zu groß.');
  }
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  return new Blob([bytes], { type: PHOTO_MIME });
}

function archiveValues(raw: unknown, label: string) {
  const input = list(raw, label);
  if (input.length < 1 || input.length > MAX_EXPECTED) throw new Error(`${label}: ungültige Anzahl Nennwerte.`);
  const values = input.map(value => decimal(str(value, label, 24))).sort(compareDecimals);
  if (new Set(values).size !== values.length) throw new Error(`${label}: doppelte Nennwerte.`);
  return values;
}
function readArchive(raw: unknown): SeriesArchive | undefined {
  if (raw === undefined) return undefined;
  const item = obj(raw, 'Serienarchiv');
  if (Object.keys(item).some(key => key !== 'baseline' && key !== 'reference')) throw new Error('Serienarchiv: unbekanntes Feld.');
  const archive: SeriesArchive = {};
  if (item.baseline !== undefined) archive.baseline = archiveValues(item.baseline, 'Gesicherte Zielliste');
  if (item.reference !== undefined) {
    const ref = obj(item.reference, 'Nennwerte der Ausgabe');
    const values = archiveValues(ref.values, 'Nennwerte der Ausgabe');
    if (ref.kind === 'manual') {
      archive.reference = { kind: 'manual', values };
    } else if (ref.kind === 'catalog') {
      const { coverage } = ref;
      if (coverage !== 'entry' && coverage !== 'partial' && coverage !== 'overview') throw new Error('Katalogliste: ungültige Abdeckung.');
      const catalogId = str(ref.catalogId, 'Katalog-ID', 120);
      if (!/^[a-z0-9-]+:[a-z0-9-]+$/.test(catalogId)) throw new Error('Katalogliste: ungültige ID.');
      const source = str(ref.source, 'Katalogquelle', 2048);
      try {
        const url = new URL(source);
        if (!/^https:\/\/\S+$/.test(source) || url.protocol !== 'https:' || !url.hostname || url.username || url.password) throw new Error();
      } catch { throw new Error('Katalogliste: ungültige HTTPS-Quelle.'); }
      archive.reference = { kind: 'catalog', values, coverage, catalogId, source };
    } else throw new Error('Serienarchiv: unbekannte Herkunft der Nennwertliste.');
  }
  return archive;
}

// Vollständig prüfen und decodieren, bevor die Wiederherstellung beginnt.
export async function decodeBackup(input: unknown, inspectImage = verifyBackupPhoto): Promise<Snapshot> {
  const data = obj(input, 'Backup');
  if (data.format !== FORMAT || (data.version !== 1 && data.version !== 2 && data.version !== VERSION)) throw new Error('Das ist kein unterstütztes Banknotenalbum-Backup (Version 1 bis 3).');
  const seriesIDs = new Set<string>();
  const keys = new Set<string>();
  const noteIDs = new Set<string>();
  const photoIDs = new Set<string>();

  const series = list(data.series, 'Serien').map((entry, i): Series => {
    const label = `Serie ${i + 1}`;
    const item = obj(entry, label);
    const seriesId = id(item.id, label);
    const identity = checkedIdentity({ country: str(item.country, 'Land', TEXT_LIMIT),
      currency: str(item.currency, 'Währung/Epoche', TEXT_LIMIT), name: str(item.name, 'Serienname', TEXT_LIMIT) });
    const key = seriesKey(identity);
    addUnique(seriesIDs, seriesId, label);
    addUnique(keys, key, label);
    const raw = list(item.expected, 'Nominale');
    if (raw.length > MAX_EXPECTED) throw new Error(`${label}: zu viele Nominale.`);
    const expected = raw.map(value => decimal(str(value, 'Nominal', 24))).sort(compareDecimals);
    if (new Set(expected).size !== expected.length) throw new Error(`${label}: doppelte Nominale.`);
    const archive = data.version !== 1 ? readArchive(item.archive) : undefined;
    return { id: seriesId, ...identity, key, expected, ...(archive ? { archive } : {}) };
  });

  const notes = list(data.notes, 'Scheine').map((entry, i): Note => {
    const label = `Schein ${i + 1}`;
    const item = obj(entry, label);
    const noteId = id(item.id, label);
    const seriesId = id(item.seriesId, 'Serien-ID');
    addUnique(noteIDs, noteId, label);
    if (!seriesIDs.has(seriesId)) throw new Error(`${label}: zugehörige Serie fehlt.`);
    return {
      id: noteId, seriesId, denomination: decimal(str(item.denomination, 'Nennwert', 24)),
      year: integer(item.year, 'Druckjahr', 1, 9999), serial: optionalText(item.serial, 'Seriennummer', TEXT_LIMIT),
      originNote: optionalText(item.originNote, 'Herkunft', NOTE_LIMIT),
      tags: optionalTags(item.tags), favorite: optionalFavorite(item.favorite),
      purchaseCents: integer(item.purchaseCents, 'Kaufpreis in Cent', 0, MAX_EUR_CENTS),
      location: optionalText(item.location, 'Aufbewahrung', 160), lentTo: optionalText(item.lentTo, 'Verliehen an', 160),
      insurance: optionalText(item.insurance, 'Versicherung', 160), grade: optionalGrade(item.grade), deletedAt: optionalStamp(item.deletedAt),
      widthMm: optionalDimension(item.widthMm, 'Breite'), heightMm: optionalDimension(item.heightMm, 'Höhe'),
      frontMotif: optionalText(item.frontMotif, 'Motiv vorne', TEXT_LIMIT), frontNote: optionalText(item.frontNote, 'Notiz vorne', NOTE_LIMIT),
      backMotif: optionalText(item.backMotif, 'Motiv hinten', TEXT_LIMIT), backNote: optionalText(item.backNote, 'Notiz hinten', NOTE_LIMIT),
      eurCents: integer(item.eurCents, 'EUR-Cent', 0, MAX_EUR_CENTS), condition: integer(item.condition, 'Zustand', 0, 10),
    };
  });

  const photos: Photos[] = [];
  for (const [i, entry] of list(data.photos, 'Fotos').entries()) {
    const label = `Fotopaar ${i + 1}`;
    const item = obj(entry, label);
    const noteId = id(item.noteId, label);
    addUnique(photoIDs, noteId, label);
    if (!noteIDs.has(noteId)) throw new Error(`${label}: zugehöriger Schein fehlt.`);
    const photo: Photos = { noteId };
    for (const side of sides) {
      const blob = decodePhoto(item[side]);
      if (blob) { await inspectImage(blob); photo[side] = blob; }
    }
    if (!photo.front && !photo.back) throw new Error(`${label}: keine Bilddaten.`);
    photos.push(photo);
  }
  return { series, notes, photos };
}

async function toDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Ein gespeichertes Foto konnte nicht gelesen werden.'));
    reader.readAsDataURL(blob);
  });
}
export async function encodeBackup({ series, notes, photos }: Snapshot) {
  const payload = { format: FORMAT, version: VERSION, exportedAt: new Date().toISOString(),
    series: series.map(({ id, country, currency, name, expected, archive }) => ({ id, country, currency, name, expected, archive })), notes };
  // Dateigröße vor dem Base64-Kodieren prüfen, damit große Sammlungen nicht unnötig RAM verbrauchen.
  const meta = JSON.stringify(payload);
  let approx = new Blob([meta]).size + 32;
  for (const photo of photos) {
    approx += photo.noteId.length + 64;
    for (const side of sides) if (photo[side]) approx += WEBP.length + Math.ceil(photo[side]!.size / 3) * 4;
  }
  if (approx > BACKUP_LIMIT) throw new Error(`Die Sammlung ist für ein einzelnes JSON-Backup zu groß (${BACKUP_LIMIT_MIB} MiB).`);
  const encoded: ({ noteId: string; front?: string; back?: string })[] = [];
  for (const photo of photos) {
    const row: (typeof encoded)[number] = { noteId: photo.noteId };
    for (const side of sides) {
      const blob = photo[side];
      if (blob) row[side] = await toDataUrl(blob);
    }
    encoded.push(row);
  }
  return new Blob([meta.slice(0, -1), ',"photos":', JSON.stringify(encoded), '}'], { type: 'application/json' });
}
export async function readBackupFile(file: File): Promise<Snapshot> {
  if (file.size > BACKUP_LIMIT) throw new Error(`Die JSON-Datei ist größer als ${BACKUP_LIMIT_MIB} MiB.`);
  let data: unknown;
  try { data = JSON.parse(await file.text()); }
  catch { throw new Error('Die Datei enthält kein lesbares JSON.'); }
  return decodeBackup(data);
}

export function downloadBackup(blob: Blob, extension = 'json') {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `banknotenalbum-${new Date().toISOString().slice(0, 10)}.${extension}`;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
