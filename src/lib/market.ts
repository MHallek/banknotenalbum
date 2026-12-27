import { compareDecimals, de, decimal } from './model.ts';
import type { Note, Series } from './model.ts';

export type MarketRow = {
  series: Series; value: string; copies: number; inGoal: boolean;
  remaining: number; filled: number; search: string;
};
const normalize = (value: string) => value.toLocaleLowerCase('de-DE').normalize('NFD').replace(/\p{M}/gu, '')
  .replaceAll('ß', 'ss').replaceAll('€', ' euro ');

export function marketRows(series: readonly Series[], notes: readonly Note[],
  lookup: (row: Series) => { values: readonly string[]; search?: string } = () => ({ values: [] })) {
  const inventory = new Map<string, Map<string, number>>();
  for (const note of notes) {
    const ofSeries = inventory.get(note.seriesId) ?? new Map<string, number>();
    ofSeries.set(note.denomination, (ofSeries.get(note.denomination) ?? 0) + 1);
    inventory.set(note.seriesId, ofSeries);
  }
  const rows: MarketRow[] = [];
  for (const row of series) {
    const owned = inventory.get(row.id);
    const target = new Set(row.expected);
    const ref = lookup(row);
    const candidates = new Set([...target, ...(owned?.keys() ?? []), ...ref.values]);
    const filled = row.expected.filter(value => owned?.has(value)).length;
    const remaining = target.size - filled;
    const currency = normalize(row.currency);
    const common = currency === 'deutsche mark' ? ' DM DEM' : currency === 'euro' ? ' EUR' : '';
    const search = normalize(`${row.country} ${row.currency} ${row.name} ${ref.search ?? ''}${common}`);
    for (const value of candidates) {
      rows.push({ series: row, value, copies: owned?.get(value) ?? 0, inGoal: target.has(value), remaining, filled, search });
    }
  }
  return rows.sort((a, b) => de.compare(a.series.country, b.series.country) || de.compare(a.series.currency, b.series.currency)
    || de.compare(a.series.name, b.series.name) || compareDecimals(a.value, b.value));
}
export function filterMarketRows(rows: readonly MarketRow[], input: string) {
  const terms = normalize(input).match(/\d[\d.,]*|[\p{L}][\p{L}\p{N}]*/gu) ?? [];
  if (!input.trim()) {
    // Eine begonnene Serie mit wenigen offenen Nennwerten hat bei der Suchliste Vorrang.
    return rows.filter(row => row.inGoal && row.copies === 0)
      .sort((a, b) => Number(b.filled > 0) - Number(a.filled > 0) || a.remaining - b.remaining);
  }
  if (!terms.length) return [];
  const words = terms.map(term => {
    if (!/^\d/.test(term)) return { term, value: null };
    // Deutsches Tausenderformat: 1.000 ist 1000, 0,5 ist 0.5.
    const clean = term.replace(/[.,]+$/, '');
    const grouped = /^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?$/.test(clean);
    try { return { term: clean, value: decimal(grouped ? clean.replaceAll('.', '') : clean) }; }
    catch { return { term: clean, value: null }; }
  });
  // Ein Nennwert allein trifft nie wegen eines Ausgabedatums im Namen.
  const hasAmount = words.some(word => word.value !== null);
  return rows.filter(row => {
    const labels: readonly string[] = row.search.match(/[\p{L}\p{N}]+/gu) ?? [];
    return (!hasAmount || words.some(word => word.value === row.value))
      && words.every(({ term, value }) => value === null ? row.search.includes(term) : row.value === value || labels.includes(term));
  });
}
export function marketStatus(inGoal: boolean, copies: number, hasGoal: boolean) {
  if (copies > 0) return copies === 1 ? '1 im Album' : `${copies} im Album`;
  if (inGoal) return 'Wird gesucht';
  return hasGoal ? 'Nicht im Sammelziel' : 'Kein Sammelziel';
}
