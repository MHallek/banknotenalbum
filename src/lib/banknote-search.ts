import { catalogValue } from './catalog.ts';
import type { CatalogEntry } from './catalog.ts';
import { banknoteProfile } from './catalogProfiles.ts';
import { catalogMotif } from './catalogMotifs.ts';
import { formatDenomination, matchesNote } from './model.ts';
import type { Note, Series } from './model.ts';
import { indexMotifs, searchBanknoteIndex } from './motif-search.ts';
import { makeExhibits } from './motifs.ts';

export type SearchCandidate = { note: Note; series: Series; entry?: CatalogEntry };

// Build only on search, once per input snapshot. No storage, cross-account cache or photo requests.
export function prepareNoteSearch(candidates: readonly SearchCandidate[]) {
  const entries = new Map(candidates.flatMap(({ note, entry }) => entry ? [[note.id, entry] as const] : []));
  let index: ReturnType<typeof indexMotifs> | undefined;
  return (raw: string, motifHits?: Set<string>): ReadonlySet<string> => {
    const query = raw.trim();
    if (!query) return new Set(candidates.map(row => row.note.id));
    index ??= indexMotifs(makeExhibits(
      [...new Map(candidates.map(row => [row.series.id, row.series] as const)).values()],
      candidates.map(row => row.note), catalogMotif,
    ));
    const numeric = /^\d+(?:[.,]\d+)*$/u.test(query);
    const amount = numeric ? catalogValue(query) : undefined;
    const matchesCatalog = ({ note, series }: SearchCandidate) => {
      const entry = entries.get(note.id);
      if (!entry) return false;
      const profile = banknoteProfile(entry.id, note.denomination);
      return matchesNote({ ...note, originNote: [note.originNote, ...(entry.aliases ?? []), profile?.issued, profile?.color, profile?.material].join(' ') },
        { ...series, country: `${series.country} ${entry.country}`, currency: `${series.currency} ${entry.code}`, name: `${series.name} ${entry.name}` }, query);
    };
    return searchBanknoteIndex(index, query, row => numeric
      ? row.note.denomination === amount || formatDenomination(row.note.denomination) === query || String(row.note.year ?? '') === query || (/^\d{4}$/u.test(query) && matchesCatalog(row))
      : matchesNote(row.note, row.series, query) || (row.note.tags ?? []).some(tag => tag.localeCompare(query, 'de', { sensitivity: 'base' }) === 0) || matchesCatalog(row), undefined, motifHits);
  };
}
