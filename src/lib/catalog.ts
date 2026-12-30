import { banknoteProfile } from './catalogProfiles.ts';
import rows from '../data/banknote-catalog.json' with { type: 'json' };
import { de, decimal, seriesKey } from './model.ts';
import type { Series, SeriesArchive, SeriesIdentity, SeriesReference } from './model.ts';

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
const byIdentity = new Map(entries.map(row => [seriesKey(row), row]));
// Genau diese beiden Katalogeinträge haben alte Vorlagen unter „Deutschland“.
const legacyEuro = new Map(entries.filter(row => row.id === 'eur:first' || row.id === 'eur:europa')
  .map(row => [seriesKey({ ...row, country: 'Deutschland' }), row]));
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
export function searchCatalog({ query = '', region = '', country = '', countries, kind = '', value = '' }: {
  query?: string; region?: string; country?: string; countries?: ReadonlySet<string>; kind?: string; value?: string;
}) {
  const tokens = searchKey(query).split(' ').filter(Boolean);
  const amount = value.trim() ? catalogValue(value) : undefined;
  if (value.trim() && !amount) return [];
  return catalog.filter(row => (!region || row.region === region) && (!country || row.country === country || row.aliases?.includes(country))
    && (!countries || countries.has(row.country)) && (!kind || row.kind === kind) && (!amount || row.expected.includes(amount))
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
  const index = new Map(series.map(row => [seriesKey(row), row]));
  for (const row of series) {
    const reference = row.archive?.reference;
    if (reference?.kind === 'catalog') {
      const key = `catalog:${reference.catalogId}`;
      // Existieren mehrere persönliche Alben derselben Ausgabe, hat die exakte Identität Vorrang.
      if (!index.has(key) || byIdentity.get(seriesKey(row))?.id === reference.catalogId) index.set(key, row);
    }
  }
  return index;
}
export function matchingCatalogSeries(entry: CatalogEntry, idx: ReadonlyMap<string, Series>) {
  const exact = idx.get(seriesKey(entry));
  const legacyKey = seriesKey({ ...entry, country: 'Deutschland' });
  const legacy = legacyEuro.get(legacyKey)?.id === entry.id ? idx.get(legacyKey) : undefined;
  const unchanged = (row?: Series) => {
    const saved = row?.archive?.reference;
    return saved?.kind !== 'catalog' || saved.catalogId === entry.id ? row : undefined;
  };
  return unchanged(exact) ?? idx.get(`catalog:${entry.id}`) ?? unchanged(legacy);
}
export function referenceFromCatalog(entry: CatalogEntry): SeriesReference {
  const coverage = entry.kind === 'partial' || entry.kind === 'overview' ? entry.kind : 'entry';
  return { kind: 'catalog', catalogId: entry.id, coverage, source: entry.source, values: entry.expected };
}
export function referenceForSeries(series: SeriesIdentity & { archive?: SeriesArchive }): SeriesReference | undefined {
  if (series.archive?.reference) return series.archive.reference;
  const key = seriesKey(series);
  const entry = byIdentity.get(key) ?? legacyEuro.get(key);
  return entry ? referenceFromCatalog(entry) : undefined;
}
export function catalogById(id: string | null) { return id ? byId.get(id) : undefined; }
export function catalogNotePath(entry: CatalogEntry, value: string) {
  return `/neu?${new URLSearchParams({ katalog: entry.id, nennwert: value })}`;
}
