import { issueArea } from './atlas.ts';
import { catalog } from './catalog.ts';
import type { CatalogEntry } from './catalog.ts';
import { de } from './model.ts';

type CurrencyFacts = { label: string; series: CatalogEntry[] };
export type CountryFacts = {
  entries: readonly CatalogEntry[]; currencies: readonly CurrencyFacts[]; denominations: number;
};
type MutableFacts = { entries: CatalogEntry[]; currencies: CurrencyFacts[]; denominations: number };
const index = new Map<string, MutableFacts>();
for (const entry of catalog) {
  // Only issuing areas: search aliases cannot move the Euro into Germany or France.
  const id = issueArea(entry.country).id;
  const facts: MutableFacts = index.get(id) ?? { entries: [], currencies: [], denominations: 0 };
  facts.entries.push(entry);
  facts.denominations += entry.expected.length;
  const name = entry.code ? `${entry.currency} (${entry.code})` : entry.currency;
  let currency = facts.currencies.find(item => item.label === name);
  if (!currency) { currency = { label: name, series: [] }; facts.currencies.push(currency); }
  currency.series.push(entry);
  index.set(id, facts);
}
for (const facts of index.values()) facts.currencies.sort((a, b) => de.compare(a.label, b.label));
export function countryFacts(areaId: string): CountryFacts | undefined { return index.get(areaId); }
export function catalogCoverage(facts: CountryFacts) {
  const { entries, denominations } = facts;
  return `${deNumber.format(entries.length)} ${entries.length === 1 ? 'Ausgabe' : 'Ausgaben'} · ${deNumber.format(denominations)} ${denominations === 1 ? 'Nennwert' : 'Nennwerte'}`;
}
const deNumber = new Intl.NumberFormat('de-DE');
