import { banknoteProfile } from './catalogProfiles';
import rows from '../data/banknote-catalog.json';
import { de, decimal, seriesKey } from './model';
import type { Series, SeriesIdentity } from './model';

export const catalogKinds = {
  regular: 'Reguläre Ausgabe', historical: 'Frühere Ausgabe', special: 'Sonderausgabe',
  partial: 'Teilauswahl', overview: 'Mehrere Ausgaben',
} as const;
export type CatalogKind = keyof typeof catalogKinds;
export type CatalogEntry = SeriesIdentity & {
  id: string; code: string; region: string; kind: CatalogKind; source: string; expected: string[]; aliases?: string[];
};
const entries = rows as CatalogEntry[];
const byId = new Map(entries.map(row => [row.id, row]));
const kindOrder: CatalogKind[] = ['regular', 'historical', 'special', 'partial', 'overview'];
export const catalog = [...entries].sort((a, b) => de.compare(a.country, b.country)
  || de.compare(a.currency, b.currency) || kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind) || de.compare(a.name, b.name));
export const catalogRegions = [...new Set(catalog.map(row => row.region))].sort(de.compare);
export const catalogTotals = {
  entries: entries.length,
  areas: new Set(entries.map(row => row.country)).size,
  values: entries.reduce((sum, row) => sum + row.expected.length, 0),
};

function searchKey(s: string) {
  return s.toLocaleLowerCase('de-DE').normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
const searchable = new Map(catalog.map(row => [row.id, searchKey([
  row.country, row.currency, row.code, row.name, ...(row.aliases ?? []),
].join(' '))]));
export function catalogValue(raw: string) {
  try {
    // Support the same presentation used on the catalog chips (1.000 and 1.000,50).
    const cleaned = raw.trim();
    const deGrouped = /^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?$/.test(cleaned);
    return decimal(deGrouped ? cleaned.replace(/\./g, '') : cleaned);
  } catch { return undefined; }
}
export function searchCatalog({ query = '', region = '', country = '', kind = '', value = '' }: {
  query?: string; region?: string; country?: string; kind?: string; value?: string;
}) {
  const tokens = searchKey(query).split(' ').filter(Boolean);
  const amount = value.trim() ? catalogValue(value) : undefined;
  if (value.trim() && !amount) return [];
  return catalog.filter(row => (!region || row.region === region) && (!country || row.country === country || row.aliases?.includes(country))
    && (!kind || row.kind === kind) && (!amount || row.expected.includes(amount))
    && matchesWords(row));

  function matchesWords(row: CatalogEntry) {
    const terms = tokens.filter(token => !searchable.get(row.id)?.includes(token));
    if (!terms.length) return true;
    return (amount ? [amount] : row.expected).some(denomination => {
      const info = banknoteProfile(row.id, denomination);
      if (!info) return false;
      const motifs = searchKey([info.front, info.back, info.detail, info.issued, info.color, info.material].join(' '));
      return terms.every(term => motifs.includes(term));
    });
  }
}

export function catalogCollectionIndex(series: Series[]) {
  return new Map(series.map(row => [seriesKey(row), row]));
}
export function matchingCatalogSeries(entry: CatalogEntry, idx: ReadonlyMap<string, Series>) {
  // The first starter pack stored common Euro issues under Deutschland. Reuse those IDs, if present.
  return idx.get(seriesKey(entry)) ?? (entry.code === 'EUR' ? idx.get(seriesKey({ ...entry, country: 'Deutschland' })) : undefined);
}
export function catalogById(id: string | null) { return id ? byId.get(id) : undefined; }
export function catalogNotePath(entry: CatalogEntry, value: string) {
  return `/neu?${new URLSearchParams({ katalog: entry.id, nennwert: value })}`;
}
