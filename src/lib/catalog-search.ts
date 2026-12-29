import { catalog, catalogById, catalogValue, searchCatalog } from './catalog.ts';
import type { CatalogEntry } from './catalog.ts';
import { catalogMotifForEntry } from './catalogMotifs.ts';
import type { Note, Series } from './model.ts';
import { indexMotifs, searchBanknoteIndex } from './motif-search.ts';
import { makeExhibits } from './motifs.ts';

let index: ReturnType<typeof indexMotifs> | undefined;
function getIndex() {
  if (!index) {
    // In-memory search rows: one per published denomination, never user notes.
    // The catalog has issue metadata, not the print year of a specimen.
    const series: Series[] = catalog.map(row => ({ ...row, key: row.id, currency: `${row.currency} ${row.code}`.trim() }));
    const notes: Note[] = catalog.flatMap(row => row.expected.map(denomination => ({
      id: JSON.stringify([row.id, denomination]), seriesId: row.id, denomination,
    })));
    index = indexMotifs(makeExhibits(series, notes, (row, value, side) => catalogMotifForEntry(catalogById(row.id), value, side)));
  }
  return index;
}

export function searchWorldCatalog(filters: Parameters<typeof searchCatalog>[0]): CatalogEntry[] {
  const query = filters.query?.trim() ?? '';
  if (!query) return searchCatalog(filters);
  const scope = searchCatalog({ ...filters, query: '' });
  if (!scope.length) return scope;
  const ids = new Set(scope.map(row => row.id));
  const value = filters.value?.trim() ? catalogValue(filters.value) : undefined;
  const numeric = /^\d+(?:[.,]\d+)*$/u.test(query);
  const queryValue = numeric ? catalogValue(query) : undefined;
  // Four digits may also refer to an issue date or a series title in the existing catalog search.
  const literal = new Set(!numeric || /^\d{4}$/u.test(query) ? searchCatalog(filters).map(row => row.id) : []);
  const hits = searchBanknoteIndex(getIndex(), query, row => literal.has(row.series.id) || (numeric && row.note.denomination === queryValue),
    row => ids.has(row.series.id) && (!value || row.note.denomination === value));
  const matchedEntries = new Set<string>();
  for (const id of hits) {
    const [entry] = JSON.parse(id) as [string, string];
    matchedEntries.add(entry);
  }
  return scope.filter(row => matchedEntries.has(row.id));
}
