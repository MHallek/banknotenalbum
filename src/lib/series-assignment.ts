import { compareDecimals, de, labelKey } from './model.ts';
import type { Note, Series, SeriesIdentity } from './model.ts';

export const NO_SERIES_NAME = 'Ohne Serie';
export const NO_SERIES_ID_PREFIX = 'unassigned_';
export const MOVE_LIMIT = 1000;
export const isUnassigned = (series: Pick<Series, 'id'>) => series.id.startsWith(NO_SERIES_ID_PREFIX);
export const reservedSeriesName = (name: string) => labelKey(name) === labelKey(NO_SERIES_NAME);
export type NoteSeriesTarget = { mode: 'existing'; seriesId: string } | { mode: 'new' } | { mode: 'unassigned' };
export type SeriesMove = { noteId: string; fromId: string };

export function matchesSeriesScope(a: SeriesIdentity, scope: Pick<SeriesIdentity, 'country' | 'currency'>) {
  const country = labelKey(scope.country), currency = labelKey(scope.currency);
  return (!country || country === labelKey(a.country)) && (!currency || currency === labelKey(a.currency));
}

export function noteChoices(series: readonly Series[], notes: readonly Note[], scope: SeriesIdentity, onlyUnassigned: boolean, rawQuery: string) {
  const byId = new Map(series.map(row => [row.id, row]));
  const words = labelKey(rawQuery).split(' ').filter(Boolean).map(word => word.replace(/(\d),(\d)/g, '$1.$2'));
  return notes.flatMap(note => {
    const from = byId.get(note.seriesId);
    if (!from || !matchesSeriesScope(from, scope) || (onlyUnassigned && !isUnassigned(from))) return [];
    const haystack = labelKey([note.denomination, from.country, from.currency, from.name, note.year, note.serial,
      note.frontMotif, note.backMotif].filter(Boolean).join(' '));
    return words.every(word => haystack.includes(word)) ? [{ note, from }] : [];
  }).sort((a,b) => de.compare(a.from.country, b.from.country) || de.compare(a.from.currency, b.from.currency) ||
    compareDecimals(a.note.denomination, b.note.denomination) || de.compare(a.note.serial ?? '', b.note.serial ?? '') || a.note.id.localeCompare(b.note.id));
}

export function collectionSeries<T extends Series>(series: readonly T[], notes: readonly Note[]) {
  const used = new Set(notes.map(note => note.seriesId));
  return series.filter(row => !isUnassigned(row) || used.has(row.id));
}
