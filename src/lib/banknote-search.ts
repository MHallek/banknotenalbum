import { catalogValue } from './catalog.ts';
import { catalogMotif } from './catalogMotifs.ts';
import { formatDenomination, matchesNote } from './model.ts';
import type { Note, Series } from './model.ts';
import { indexMotifs, searchBanknoteIndex } from './motif-search.ts';
import { makeExhibits } from './motifs.ts';

export type SearchCandidate = { note: Note; series: Series };

// Build only on search, once per input snapshot. No storage, cross-account cache or photo requests.
export function prepareNoteSearch(candidates: readonly SearchCandidate[]) {
  let index: ReturnType<typeof indexMotifs> | undefined;
  return (raw: string): ReadonlySet<string> => {
    const query = raw.trim();
    if (!query) return new Set(candidates.map(row => row.note.id));
    index ??= indexMotifs(makeExhibits(
      [...new Map(candidates.map(row => [row.series.id, row.series] as const)).values()],
      candidates.map(row => row.note), catalogMotif,
    ));
    const numeric = /^\d+(?:[.,]\d+)*$/u.test(query);
    const amount = numeric ? catalogValue(query) : undefined;
    return searchBanknoteIndex(index, query, row => numeric
      ? row.note.denomination === amount || formatDenomination(row.note.denomination) === query || String(row.note.year ?? '') === query
      : matchesNote(row.note, row.series, query) || (row.note.tags ?? []).some(tag => tag.localeCompare(query, 'de', { sensitivity: 'base' }) === 0));
  };
}
