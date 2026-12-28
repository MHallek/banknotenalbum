import type { Note, Series, Side } from './model';
import { isUnassigned } from './series-assignment.ts';
import { labelKey, MAX_EUR_CENTS } from './model.ts';

export const MAX_BULK = 200;
export type PhotoRef = { note_id: string; side: Side };
export type Filters = {
  query: string; tags: string; country: string; currency: string; series: string; condition: string;
  from: string; to: string; min: string; max: string; origin: string; motif: string; photo: string;
  unassigned: boolean; duplicate: boolean; favorite: boolean;
};
export const emptyFilters: Filters = { query: '', tags: '', country: '', currency: '', series: '', condition: '', from: '', to: '', min: '', max: '', origin: '', motif: '', photo: '', unassigned: false, duplicate: false, favorite: false };
export type SavedView = { id: string; name: string; filters: Filters };
export function validFilters(raw: unknown): Filters {
  const source = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  return Object.fromEntries(Object.entries(emptyFilters).map(([key, fallback]) => {
    const value = source[key];
    return [key, typeof value === 'string' && typeof fallback === 'string' ? value.slice(0, 200) : typeof value === 'boolean' && typeof fallback === 'boolean' ? value : fallback];
  })) as Filters;
}
export function tagsFrom(values: readonly string[]) {
  const unique = new Map<string, string>();
  for (const raw of values) {
    const value = raw.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (value && !unique.has(labelKey(value))) unique.set(labelKey(value), value);
  }
  return [...unique.values()].slice(0, 25);
}
export function tagsInput(value: string) { return tagsFrom(value.split(/[;,]/)); }
const includes = (value: string, query: string) => labelKey(value).includes(labelKey(query));
export function moneyBound(raw: string) {
  const text = raw.trim().replace(',', '.');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(text)) return undefined;
  const cents = Math.round(Number(text) * 100);
  return cents <= MAX_EUR_CENTS ? cents : undefined;
}
function yearBound(text: string) { return /^\d{1,4}$/.test(text.trim()) && +text >= 1 ? +text : undefined; }
export function filterError(f: Filters) {
  const a = yearBound(f.from), b = yearBound(f.to), c = moneyBound(f.min), d = moneyBound(f.max);
  if ((f.from.trim() && a === undefined) || (f.to.trim() && b === undefined)) return 'Gib Druckjahre zwischen 1 und 9999 ein.';
  if ((f.min.trim() && c === undefined) || (f.max.trim() && d === undefined)) return 'Gib EUR-Beträge mit höchstens zwei Nachkommastellen ein.';
  if ((a !== undefined && b !== undefined && a > b) || (c !== undefined && d !== undefined && c > d)) return 'Der Von-Wert darf nicht größer als der Bis-Wert sein.';
  return '';
}
export function filterNotes(notes: readonly Note[], series: readonly Series[], refs: readonly PhotoRef[], f: Filters) {
  if (filterError(f)) return [];
  const groups = new Map(series.map(s => [s.id, s]));
  const photos = new Map<string, number>();
  for (const ref of refs) photos.set(ref.note_id, (photos.get(ref.note_id) ?? 0) | (ref.side === 'front' ? 1 : 2));
  const copies = new Map<string, number>();
  const copyKey = (n: Note) => JSON.stringify([n.seriesId, n.denomination]);
  for (const n of notes) if (!n.deletedAt && groups.has(n.seriesId) && !isUnassigned(groups.get(n.seriesId)!)) copies.set(copyKey(n), (copies.get(copyKey(n)) ?? 0) + 1);
  const yearFrom = yearBound(f.from), yearTo = yearBound(f.to), min = moneyBound(f.min), max = moneyBound(f.max), tags = tagsInput(f.tags);
  return notes.filter(n => {
    const s = groups.get(n.seriesId);
    if (!s || n.deletedAt) return false;
    const flags = photos.get(n.id) ?? 0;
    const keywords = [s.country, s.currency, s.name, n.denomination, n.year, n.serial, n.frontMotif, n.backMotif, n.originNote, ...(n.tags ?? [])].join(' ');
    return labelKey(f.query).split(/\s+/).every(term => includes(keywords, term))
      && tags.every(t => n.tags?.some(actual => labelKey(actual) === labelKey(t)))
      && (!f.country || s.country === f.country) && (!f.currency || labelKey(s.currency) === labelKey(f.currency))
      && (!f.series || s.id === f.series) && (!f.condition || (f.condition === 'UNC' ? n.grade === 'UNC' : f.condition === 'unknown' ? n.condition === undefined && !n.grade : n.grade !== 'UNC' && n.condition === Number(f.condition)))
      && (yearFrom === undefined || (n.year !== undefined && n.year >= yearFrom)) && (yearTo === undefined || (n.year !== undefined && n.year <= yearTo))
      && (min === undefined || (n.eurCents !== undefined && n.eurCents >= min)) && (max === undefined || (n.eurCents !== undefined && n.eurCents <= max))
      && includes(n.originNote ?? '', f.origin) && includes([n.frontMotif, n.backMotif].join(' '), f.motif)
      && (!f.photo || (f.photo === 'none' && !flags) || (f.photo === 'front' && !(flags & 1)) || (f.photo === 'back' && !(flags & 2)))
      && (!f.unassigned || isUnassigned(s)) && (!f.duplicate || (copies.get(copyKey(n)) ?? 0) > 1) && (!f.favorite || Boolean(n.favorite));
  });
}
export function summarizeCosts(notes: readonly Note[]) {
  let comparable = 0, bought = 0, valued = 0, cost = 0n, value = 0n, matchedCost = 0n, matchedValue = 0n;
  for (const n of notes) {
    if (n.deletedAt) continue;
    if (n.purchaseCents !== undefined) { bought++; cost += BigInt(n.purchaseCents); }
    if (n.eurCents !== undefined) { valued++; value += BigInt(n.eurCents); }
    if (n.purchaseCents !== undefined && n.eurCents !== undefined) {
      comparable++; matchedCost += BigInt(n.purchaseCents); matchedValue += BigInt(n.eurCents);
    }
  }
  return { comparable, bought, valued, cost, value, matchedCost, matchedValue, difference: matchedValue - matchedCost };
}
