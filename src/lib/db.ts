import { checkedIdentity, labelKey, seriesKey, sides } from './model';
import type { LiveSeries, Note, PhotoChanges, Photos, SeriesIdentity, SeriesReference, Side, Snapshot } from './model';
import { PHOTO_MIME, STORED_PHOTO_LIMIT } from './images';
import { supabase } from './supabase';
import { NO_SERIES_ID_PREFIX, NO_SERIES_NAME, reservedSeriesName } from './series-assignment';
import type { NoteSeriesTarget, SeriesMove } from './series-assignment';

import { validFilters } from './collection-tools';
import type { Filters, PhotoRef, SavedView } from './collection-tools';

type NoteData = Omit<Note, 'id' | 'seriesId'>;
type NoteRow = { id: string; series_id: string; data: NoteData };
type AlbumState = { onboarded: boolean; revision: number };
type PhotoRow = { note_id: string; side: Side; image: string };
type ApiResult<T> = { data: T | null; error: unknown };
const changeEvent = 'banknotenalbum:data';
const PAGE = 250;
const CHUNK_BYTES = 3_000_000;

function client() {
  if (!supabase) throw new Error('Die Supabase-Verbindung ist noch nicht eingerichtet.');
  return supabase;
}
function unwrap<T>(result: ApiResult<T>): T | null {
  if (result.error) throw result.error;
  return result.data;
}
function changed() { window.dispatchEvent(new Event(changeEvent)); }
export function onAlbumChange(callback: () => void) {
  window.addEventListener(changeEvent, callback);
  return () => window.removeEventListener(changeEvent, callback);
}

async function membership() {
  const row = unwrap(await client().from('banknote_members').select('onboarded,revision').maybeSingle());
  if (!row) throw new Error('Dieses Konto ist nicht für das Album freigegeben.');
  return row as AlbumState;
}
async function readPages<T>(query: (start: number, end: number) => PromiseLike<ApiResult<unknown>>): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; ) {
    const result = await query(offset, offset + PAGE - 1);
    if (result.error && typeof result.error === 'object' && 'code' in result.error && result.error.code === 'PGRST103') break;
    const page = unwrap(result) as T[] | null;
    if (!page?.length) break;
    rows.push(...page);
    // Nicht voraussetzen, dass das API-Zeilenlimit mindestens PAGE beträgt.
    offset += page.length;
  }
  return rows;
}
async function currentOwner() {
  const id = (await client().auth.getSession()).data.session?.user.id;
  if (!id) throw new Error('Sitzung nicht verfügbar.');
  return id;
}
function allSeries(owner: string) {
  return readPages<LiveSeries>((from, to) => client().from('banknote_series').select('id,key,country,currency,name,expected,archive,edit_token').eq('owner_id',owner).order('id').range(from, to));
}
async function allNotes(owner: string): Promise<Note[]> {
  const rows = await readPages<NoteRow>((from, to) => client().from('banknote_notes').select('id,series_id,data').eq('owner_id',owner).order('id').range(from, to));
  return rows.map(row => ({ ...row.data, id: row.id, seriesId: row.series_id }));
}
export async function readAlbum() {
  const owner = await currentOwner();
  // Verhindert inkonsistente Kombinationen, falls ein anderes Gerät gerade schreibt.
  for (let attempt = 0; attempt < 3; attempt++) {
    const before = await membership();
    const [series, all, photoRefs] = await Promise.all([allSeries(owner), allNotes(owner), allPhotoRefs(owner)]);
    if ((await membership()).revision === before.revision) return { ...before, series, notes: all.filter(note => !note.deletedAt), trash: all.filter(note => note.deletedAt), photoRefs };
  }
  throw new Error('Das Album wurde beim Laden geändert. Versuche es bitte erneut.');
}
export type AlbumData = Awaited<ReturnType<typeof readAlbum>>;
export async function readOnlyAlbum(owner: string): Promise<AlbumData> {
  const [series, notes, photoRefs] = await Promise.all([allSeries(owner), allNotes(owner), allPhotoRefs(owner)]);
  return { series, notes: notes.filter(note => !note.deletedAt), photoRefs, trash: [], revision: 0, onboarded: true };
}

export async function startEmpty() {
  unwrap(await client().rpc('banknote_start', { p_rows: [] }));
  changed();
}
export async function addCatalogTarget(input: SeriesIdentity, expected: string[], reference: SeriesReference) {
  const identity = await canonicalIdentity(input);
  // Namenskonflikte werden weiterhin ignoriert; ein persönliches Ziel bleibt unberührt.
  unwrap(await client().rpc('banknote_start', { p_rows: [{ ...identity, expected, archive: { reference }, key: seriesKey(identity), id: crypto.randomUUID() }] }));
  changed();
}
async function canonicalIdentity(value: SeriesIdentity, omitId?: string) {
  const identity = checkedIdentity(value);
  const rows = (await allSeries(await currentOwner())).filter(row => row.id !== omitId);
  const country = rows.find(row => labelKey(row.country) === labelKey(identity.country));
  const currency = rows.find(row => labelKey(row.country) === labelKey(identity.country) && labelKey(row.currency) === labelKey(identity.currency));
  return { ...identity, country: country?.country ?? identity.country, currency: currency?.currency ?? identity.currency };
}
export async function saveSeries(input: SeriesIdentity, expected: string[], existing?: { id: string; token: string },
  reference?: SeriesReference, moves: readonly SeriesMove[] = []) {
  const identity = await canonicalIdentity(input, existing?.id);
  if (reservedSeriesName(identity.name) && !existing) throw new Error('„Ohne Serie“ ist für noch nicht einsortierte Scheine reserviert. Wähle einen anderen Namen.');
  const target = existing?.id ?? crypto.randomUUID();
  const fields = { p_id: target, p_key: seriesKey(identity), p_country: identity.country, p_currency: identity.currency,
    p_name: identity.name, p_expected: expected, p_reference: reference ?? null };
  const result = moves.length
    ? await client().rpc('banknote_create_series_with_notes', { ...fields, p_moves: Object.fromEntries(moves.map(move => [move.noteId, move.fromId])) })
    : await client().rpc('banknote_save_series_archive', { ...fields, p_edit: Boolean(existing), p_token: existing?.token ?? null });
  refreshOnConflict(result.error);
  unwrap(result);
  changed();
  return target;
}
function refreshOnConflict(error: unknown) {
  if (error && typeof error === 'object' && 'code' in error && error.code === 'PT409') changed();
}
export async function deleteSeries(id: string) {
  unwrap(await client().rpc('banknote_delete_series', { p_id: id }));
  changed();
}
function encodePhoto(blob: Blob) {
  if (blob.type !== PHOTO_MIME || blob.size > STORED_PHOTO_LIMIT) throw new Error('Ein Foto ist ungültig oder zu groß.');
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('Ein Foto konnte nicht gelesen werden.'));
    reader.readAsDataURL(blob);
  });
}
function decodePhoto(encoded: string) {
  const binary = atob(encoded);
  const bytes = Uint8Array.from(binary, value => value.charCodeAt(0));
  return new Blob([bytes], { type: PHOTO_MIME });
}
export async function saveNote(input: SeriesIdentity, fields: NoteData, changes: PhotoChanges, target: NoteSeriesTarget,
  note?: Pick<Note, 'id' | 'seriesId'>) {
  const identity = target.mode === 'existing' ? checkedIdentity(input)
    : await canonicalIdentity(target.mode === 'unassigned' ? { ...input, name: NO_SERIES_NAME } : input);
  if (target.mode === 'new' && reservedSeriesName(identity.name)) throw new Error('Nutze für „Ohne Serie“ die passende Option im Serienfeld.');
  const photos: Partial<Record<Side, string | null>> = {};
  for (const side of sides) {
    const entry = changes[side];
    if (entry !== undefined) photos[side] = entry === null ? null : await encodePhoto(entry);
  }
  const result = await client().rpc('banknote_save_note_assignment', {
    p_id: note?.id ?? crypto.randomUUID(), p_from: note?.seriesId ?? null, p_mode: target.mode,
    p_series_id: target.mode === 'existing' ? target.seriesId : `${target.mode === 'unassigned' ? NO_SERIES_ID_PREFIX : ''}${crypto.randomUUID()}`,
    p_key: seriesKey(identity), p_country: identity.country, p_currency: identity.currency,
    p_name: identity.name, p_data: fields, p_photos: photos,
  });
  refreshOnConflict(result.error);
  const seriesId = unwrap(result);
  if (typeof seriesId !== 'string') throw new Error('Der Server hat keine Serien-ID zurückgegeben.');
  changed();
  return seriesId;
}
export async function deleteNote(id: string) {
  unwrap(await client().rpc('banknote_delete_note', { p_id: id }));
  changed();
}
async function readPhotoBatch(noteIds: string[], signal?: AbortSignal, viewerTarget?: string) {
  const request = viewerTarget
    ? client().rpc('banknote_view_photos', { p_uid: viewerTarget, p_note_ids: noteIds })
    : client().rpc('banknote_read_photos', { p_note_ids: noteIds });
  const rows = unwrap(await (signal ? request.abortSignal(signal) : request)) as PhotoRow[] | null;
  const result = new Map<string, Photos>();
  for (const row of rows ?? []) {
    const photo = result.get(row.note_id) ?? { noteId: row.note_id };
    photo[row.side] = decodePhoto(row.image);
    result.set(row.note_id, photo);
  }
  return [...result.values()];
}
export async function readPhotos(noteId: string, signal?: AbortSignal, viewerTarget?: string) {
  return (await readPhotoBatch([noteId], signal, viewerTarget))[0] ?? null;
}
function allPhotoRefs(owner: string) {
  return readPages<PhotoRef>((from, to) => client().from('banknote_photos').select('note_id,side').eq('owner_id',owner)
    .order('note_id').order('side').range(from, to));
}
export async function readSnapshot(): Promise<Snapshot> {
  const { revision, series, notes, trash, photoRefs: refs } = await readAlbum();
  const ids = [...new Set(refs.map(row => row.note_id))];
  const photos: Photos[] = [];
  for (let i = 0; i < ids.length; i += 4) photos.push(...await readPhotoBatch(ids.slice(i, i + 4)));
  if ((await membership()).revision !== revision) throw new Error('Das Album wurde während des Exports geändert. Starte den Export erneut.');
  return { series: series.map(({ edit_token: _token, ...rest }) => rest), notes: [...notes, ...trash], photos };
}

async function* photoRows(photos: Photos[]) {
  for (const { noteId, ...photo } of photos) for (const side of sides) {
    const blob = photo[side];
    if (blob) yield { note_id: noteId, side, image: await encodePhoto(blob) };
  }
}
async function* batches(rows: Iterable<object> | AsyncIterable<object>) {
  const encoder = new TextEncoder();
  let batch: object[] = [];
  let size = 2;
  for await (const row of rows) {
    const bytes = encoder.encode(JSON.stringify(row)).byteLength + 1;
    if (size + bytes > CHUNK_BYTES || batch.length >= 100) {
      if (batch.length) yield batch;
      batch = [];
      size = 2;
    }
    if (bytes + 2 > CHUNK_BYTES) throw new Error('Ein Backup-Eintrag ist zu groß.');
    batch.push(row);
    size += bytes;
  }
  if (batch.length) yield batch;
}
export async function replaceSnapshot(snapshot: Snapshot) {
  const { revision } = await membership();
  const job = crypto.randomUUID();
  let part = 0;
  async function stage(kind: string, rows: Iterable<object> | AsyncIterable<object>) {
    for await (const batch of batches(rows)) {
      unwrap(await client().rpc('banknote_stage_import', { p_job: job, p_part: part, p_kind: kind, p_payload: batch }));
      part++;
    }
  }
  try {
    await stage('series', snapshot.series);
    await stage('notes', snapshot.notes.map(({ id, seriesId, ...data }) => ({ id, series_id: seriesId, data })));
    await stage('photos', photoRows(snapshot.photos));
    unwrap(await client().rpc('banknote_commit_import', { p_job: job, p_parts: part, p_revision: revision }));
    changed();
  } catch (err) {
    try { await client().rpc('banknote_cancel_import', { p_job: job }); } catch { /* Erneuter Import räumt alte Übertragungen auf. */ }
    changed();
    throw err;
  }
}
export type WorkshopAction = 'trash' | 'restore' | 'purge' | 'move' | 'tags' | 'details';
export async function workshopAction(action: WorkshopAction, ids: string[], revision: number, target?: string, patch?: Record<string, unknown>) {
  const result = await client().rpc('banknote_workshop_action', { p_action: action, p_ids: ids, p_revision: revision, p_target: target ?? null, p_patch: patch ?? {} });
  refreshOnConflict(result.error);
  unwrap(result);
  changed();
}
export async function undoState(): Promise<string | null> {
  const token = unwrap(await client().rpc('banknote_undo_state'));
  return typeof token === 'string' ? token : null;
}
export async function undoNoteAction(token: string) {
  unwrap(await client().rpc('banknote_undo_note_action', { p_token: token }));
  changed();
}
export async function readSavedViews(): Promise<SavedView[]> {
  const rows = await readPages<{ id: string; name: string; filters: unknown }>((from, to) => client().from('banknote_saved_views')
    .select('id,name,filters').order('name').order('id').range(from, to));
  return rows.map(row => ({ ...row, filters: validFilters(row.filters) }));
}
export async function saveView(name: string, filters: Filters) {
  unwrap(await client().from('banknote_saved_views').insert({ name, filters }));
}
export async function deleteView(id: string) {
  unwrap(await client().from('banknote_saved_views').delete().eq('id', id));
}
export function errorText(error: unknown) {
  const message = error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' ? error.message : '';
  if (/banknote_(saved_views|workshop_action|undo_state|undo_note_action)|banknote_note_journal/i.test(message))
    return 'Führe zuerst sammlungswerkstatt.sql im Supabase SQL Editor aus.';
  if (/Could not find the function.*banknote_(save_note_assignment|create_series_with_notes)/i.test(message))
    return 'Die Serienzuordnung ist in Supabase noch nicht eingerichtet. Führe einmal serienzuordnung.sql im SQL Editor aus.';
  if (/banknote_series\.(archive|edit_token)|banknote_save_series_archive/.test(message)) return 'Das Serienarchiv fehlt in Supabase. Führe zuerst die Datei serienarchiv.sql im SQL Editor aus.';
  if (/failed to fetch|load failed|networkerror|network error/i.test(message)) return 'Supabase ist gerade nicht erreichbar. Prüfe die Verbindung und versuche es erneut.';
  return message || 'Die Aktion war nicht möglich.';
}
