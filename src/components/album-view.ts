import { prepareNoteSearch } from '../lib/banknote-search';
import { issueArea } from '../lib/atlas';
import { catalog, catalogById, catalogCollectionIndex, catalogValue, matchingCatalogSeries, referenceForSeries, referenceFromCatalog } from '../lib/catalog';
import type { CatalogEntry } from '../lib/catalog';
import { albumSlots, countryLetter, de, groupCollection } from '../lib/model';
import type { CountryGroup, Note, Series, SeriesGroup } from '../lib/model';

export type AlbumSeries = SeriesGroup & { owned: Note[]; missing: Array<[string, Note[]]> };
export type AlbumCountry = Omit<CountryGroup, 'currencies'> & {
  currencies: Array<Omit<CountryGroup['currencies'][number], 'series'> & { series: AlbumSeries[] }>;
};
export type SeriesOrder = 'standard' | 'fortschritt' | 'luecken' | 'name';
export function seriesOrder(value: string | null): SeriesOrder {
  return value === 'fortschritt' || value === 'luecken' || value === 'name' ? value : 'standard';
}

export function isIncomplete(group: SeriesGroup) { return group.metrics.total > group.metrics.owned; }
export function matchesCountries(countries: readonly CountryGroup[], letter: string, country: string, territory: string) {
  return countries.filter(row => (!letter || countryLetter(row.label) === letter) && (!country || row.key === country)
    && (!territory || issueArea(row.label).id === territory));
}
export type CatalogSlot = { entry: CatalogEntry; value: string; existing?: Series };
const emptySlots: ReadonlyMap<string, CatalogSlot> = new Map();

export function albumScope(countries: CountryGroup[], showAll: boolean) {
  if (!showAll) return { countries, catalogSlots: emptySlots };
  const realGroups = countries.flatMap(row => row.currencies.flatMap(currency => currency.series));
  const realById = new Map(realGroups.map(group => [group.series.id, group]));
  const series = realGroups.map(group => group.series);
  const notes = realGroups.flatMap(group => group.notes);
  const index = catalogCollectionIndex(series);
  const owned = new Map<string, Set<string>>();
  for (const group of realGroups) {
    const ref = referenceForSeries(group.series);
    if (ref?.kind !== 'catalog') continue;
    const values = owned.get(ref.catalogId) ?? new Set<string>();
    for (const note of group.notes) values.add(note.denomination);
    owned.set(ref.catalogId, values);
  }
  const catalogSlots = new Map<string, CatalogSlot>();
  for (const entry of catalog) {
    const existing = matchingCatalogSeries(entry, index);
    const ownedValues = owned.get(entry.id) ?? new Set(realById.get(existing?.id ?? '')?.notes.map(note => note.denomination));
    const missing = entry.expected.filter(value => !ownedValues.has(value));
    if (!missing.length) continue;
    const id = existing && issueArea(existing.country).id === issueArea(entry.country).id ? existing.id : `catalog:${entry.id}`;
    if (id !== existing?.id) series.push({ ...entry, id, key: id, archive: { reference: referenceFromCatalog(entry) } });
    for (const value of missing) {
      const noteId = `catalog:${entry.id}:${value}`;
      notes.push({ id: noteId, seriesId: id, denomination: value });
      catalogSlots.set(noteId, { entry, value, existing });
    }
  }
  return {
    countries: groupCollection(series, notes).map(row => ({ ...row, currencies: row.currencies.map(currency => ({ ...currency,
      series: currency.series.map(group => ({ ...group,
        metrics: realById.get(group.series.id)?.metrics ?? { ...group.metrics, copies: 0, owned: 0 },
      })),
    })) })),
    catalogSlots,
  };
}

export function albumAreaLabel(countries: readonly CountryGroup[], id: string) {
  return countries.map(row => issueArea(row.label)).find(area => area.id === id)?.label;
}

export function albumCandidates(countries: readonly CountryGroup[], catalogSlots: ReadonlyMap<string, CatalogSlot>,
  { region, kind, value, incomplete, year }: { region: string; kind: string; value: string; incomplete: boolean; year?: number }) {
  const amount = value.trim() ? catalogValue(value) : undefined;
  return countries.flatMap(row => row.currencies.flatMap(currency => currency.series
    .filter(group => !incomplete || (!group.series.id.startsWith('catalog:') && isIncomplete(group)))
    .flatMap(group => {
      const ref = referenceForSeries(group.series);
      const catalogEntry = ref?.kind === 'catalog' ? catalogById(ref.catalogId) : undefined;
      return group.notes.flatMap(note => {
        const entry = catalogSlots.get(note.id)?.entry ?? catalogEntry;
        if ((year !== undefined && note.year !== year) || (value.trim() && note.denomination !== amount)
          || (region && entry?.region !== region) || (kind && entry?.kind !== kind)) return [];
        return [{ note, series: group.series, entry }];
      });
    })));
}

export { prepareNoteSearch };

export function collectionOf(countries: readonly CountryGroup[], search: string, onlyOwned: boolean, onlyIncomplete: boolean, order: SeriesOrder, hits?: ReadonlySet<string>, includeEmpty = false): AlbumCountry[] {
  const hasSearch = Boolean(search.trim());
  return countries.map(row => ({ ...row, currencies: row.currencies.map(currency => {
    const series = currency.series.filter(item => !onlyIncomplete || (!item.series.id.startsWith('catalog:') && isIncomplete(item))).map(group => {
      const lots = hits
        ? albumSlots({ ...group, series: includeEmpty && !hasSearch ? group.series : { ...group.series, expected: [] }, notes: group.notes.filter(note => hits.has(note.id)) })
        : albumSlots(group, search);
      return { ...group, owned: lots.flatMap(([, copies]) => copies), missing: onlyOwned ? [] : lots.filter(([, copies]) => !copies.length) };
    }).filter(group => includeEmpty || group.owned.length > 0);
    if (order !== 'standard') series.sort((a, b) => {
      const am = a.metrics, bm = b.metrics;
      if (order === 'fortschritt') {
        const rank = (am.total ? am.owned / am.total : -1) - (bm.total ? bm.owned / bm.total : -1);
        if (rank) return -rank;
      }
      if (order === 'luecken') {
        const gaps = (bm.total - bm.owned) - (am.total - am.owned);
        if (gaps) return gaps;
        if (Boolean(am.total) !== Boolean(bm.total)) return am.total ? -1 : 1;
      }
      return de.compare(a.series.name, b.series.name);
    });
    return { ...currency, series };
  }).filter(currency => currency.series.length) })).filter(row => row.currencies.length);
}
