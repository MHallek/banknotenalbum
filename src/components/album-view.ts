import { prepareNoteSearch } from '../lib/banknote-search';
import { issueArea } from '../lib/atlas';
import { albumSlots, countryLetter, de } from '../lib/model';
import type { CountryGroup, Note, SeriesGroup } from '../lib/model';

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
export function prepareAlbumSearch(countries: readonly CountryGroup[], onlyIncomplete: boolean, year?: number) {
  return prepareNoteSearch(countries.flatMap(row => row.currencies.flatMap(currency => currency.series
    .filter(group => !onlyIncomplete || isIncomplete(group))
    .flatMap(group => group.notes.filter(note => year === undefined || note.year === year)
      .map(note => ({ note, series: group.series }))))));
}

export function collectionOf(countries: readonly CountryGroup[], search: string, onlyOwned: boolean, onlyIncomplete: boolean, order: SeriesOrder, hits?: ReadonlySet<string>): AlbumCountry[] {
  const hasSearch = Boolean(search.trim());
  return countries.map(row => ({ ...row, currencies: row.currencies.map(currency => {
    const series = currency.series.filter(item => !onlyIncomplete || isIncomplete(item)).map(group => {
      const lots = hasSearch && hits
        ? albumSlots({ ...group, series: { ...group.series, expected: [] }, notes: group.notes.filter(note => hits.has(note.id)) })
        : albumSlots(group, search);
      return { ...group, owned: lots.flatMap(([, copies]) => copies), missing: onlyOwned ? [] : lots.filter(([, copies]) => !copies.length) };
    }).filter(group => (!onlyOwned && !hasSearch) || group.owned.length > 0);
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
