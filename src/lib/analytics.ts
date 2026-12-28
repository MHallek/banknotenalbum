import { decadeOf } from './chronology.ts';
import { compareDecimals, de, formatDenomination, measureSeries, sumMetrics } from './model.ts';
import type { CountryGroup, Metrics, Note, Series, SeriesGroup } from './model.ts';

export const UNKNOWN = 'unknown' as const;
export const UNC_BUCKET = 11;
export type Scope = { country: string; currency: string; series: string };
export const emptyScope: Scope = { country: '', currency: '', series: '' };
export type Bucket = number | typeof UNKNOWN;
export type Facets = { decade?: Bucket; condition?: Bucket; value?: Bucket };
export type Facet = keyof Facets;
const bands = [0, 1000, 5000, 10000] as const;
export const bandLabels = ['Unter 10 €', '10 bis unter 50 €', '50 bis unter 100 €', 'Ab 100 €'];
export const number = new Intl.NumberFormat('de-DE');
export function percent(part: number, total: number) { return total ? (part === total ? 100 : Math.min(99, Math.round(part / total * 100))) : undefined; }

export function bucket(note: Note, kind: Facet): Bucket {
  if (kind === 'decade') return decadeOf(note.year) ?? UNKNOWN;
  if (kind === 'condition') return note.grade === 'UNC' ? UNC_BUCKET : note.condition ?? UNKNOWN;
  if (note.eurCents === undefined) return UNKNOWN;
  let index = 0;
  for (let i = 1; i < bands.length; i++) if (note.eurCents >= bands[i]) index = i;
  return index;
}
export function bucketLabel(kind: Facet, key: Bucket) {
  if (key === UNKNOWN) return kind === 'decade' ? 'Ohne Druckjahr' : kind === 'condition' ? 'Ohne Zustandsnote' : 'Ohne EUR-Angabe';
  if (kind === 'decade') return `${key}–${key + 9}`;
  if (kind === 'value') return bandLabels[key];
  if (kind === 'condition' && key === UNC_BUCKET) return 'UNC · unzirkuliert';
  return key === 0 ? '0 · perfekt' : key === 10 ? '10 · sehr schlecht' : String(key);
}
export function selectedNotes(notes: readonly Note[], facets: Facets, except?: Facet) {
  const checks = (Object.entries(facets) as [Facet, Bucket | undefined][]).filter(([key, value]) => key !== except && value !== undefined);
  return checks.length ? notes.filter(note => checks.every(([key, value]) => bucket(note, key) === value)) : notes;
}
export function distribution(notes: readonly Note[], kind: Facet) {
  const counts = new Map<Bucket, number>();
  if (kind !== 'decade') for (let i = 0; i < (kind === 'condition' ? 11 : bands.length); i++) counts.set(i, 0);
  for (const note of notes) {
    const bin = bucket(note, kind);
    counts.set(bin, (counts.get(bin) ?? 0) + 1);
  }
  if (kind !== 'decade' && !counts.has(UNKNOWN)) counts.set(UNKNOWN, 0);
  return [...counts.entries()].sort(([a], [b]) => a === b ? 0 : a === UNKNOWN ? 1 : b === UNKNOWN ? -1 : a - b)
    .map(([key, count]) => ({ key, count, label: bucketLabel(kind, key) }));
}
export type Bin = ReturnType<typeof distribution>[number];
export type DataRow = {
  key: string; label: string; detail?: string; metrics: Metrics; matched: Metrics; distinct: number;
  seriesId?: string; denomination?: string;
};
export function scoped(countries: CountryGroup[], scope: Scope) {
  const tree = countries.filter(item => !scope.country || item.key === scope.country).map(country => ({
    ...country, currencies: country.currencies.filter(item => !scope.currency || item.key === scope.currency).map(currency => ({
      ...currency, series: currency.series.filter(group => !scope.series || group.series.id === scope.series),
    })),
  }));
  return { tree, groups: tree.flatMap(country => country.currencies.flatMap(currency => currency.series)) };
}
export function nextScope(scope: Scope, key: string): Scope {
  if (!scope.country) return { ...emptyScope, country: key };
  if (!scope.currency) return { ...scope, currency: key, series: '' };
  if (!scope.series) return { ...scope, series: key };
  return scope;
}
export function analytics(countries: CountryGroup[], scope: Scope, facets: Facets) {
  const { tree, groups } = scoped(countries, scope);
  const entries = groups.map(group => {
    const items = selectedNotes(group.notes, facets);
    return { group, items, metrics: items === group.notes ? group.metrics : measureSeries(group.series, items),
      distinct: new Set(items.map(note => note.denomination)).size };
  });
  const lookup = new Map(entries.map(entry => [entry.group.series.id, entry]));
  function row(key: string, label: string, items: SeriesGroup[], detail?: string, seriesId?: string): DataRow {
    const parts = items.map(({ series }) => lookup.get(series.id)!);
    return { key, label, detail, seriesId, metrics: sumMetrics(items), matched: sumMetrics(parts), distinct: parts.reduce((n, part) => n + part.distinct, 0) };
  }
  function denominations(group: SeriesGroup): DataRow[] {
    const entry = lookup.get(group.series.id)!;
    const all = new Map(group.series.expected.map(value => [value, [] as Note[]]));
    const active = new Map<string, Note[]>();
    function put(map: Map<string, Note[]>, note: Note) {
      const lot = map.get(note.denomination);
      if (lot) lot.push(note); else map.set(note.denomination, [note]);
    }
    group.notes.forEach(note => put(all, note));
    entry.items.forEach(note => put(active, note));
    const expected = new Set(group.series.expected);
    return [...all].sort(([a], [b]) => compareDecimals(a, b)).map(([value, notes]) => {
      const projected: Series = { ...group.series, expected: expected.has(value) ? [value] : [] };
      const matches = active.get(value) ?? [];
      return { key: value, label: formatDenomination(value), detail: expected.has(value) ? (notes.length ? 'Im Sammelziel · vorhanden' : 'Im Sammelziel · fehlt') : 'Außerhalb des Sammelziels',
        metrics: measureSeries(projected, notes), matched: measureSeries(projected, matches), distinct: matches.length ? 1 : 0,
        seriesId: group.series.id, denomination: value };
    });
  }
  const rows = !scope.country ? tree.map(country => row(country.key, country.label, country.currencies.flatMap(currency => currency.series)))
    : !scope.currency ? tree.flatMap(country => country.currencies.map(currency => row(currency.key, currency.label, currency.series)))
    : !scope.series ? groups.map(group => row(group.series.id, group.series.name, [group], group.series.currency, group.series.id))
    : groups.flatMap(denominations);
  const metrics = sumMetrics(groups);
  const matched = sumMetrics(entries);
  return { tree, groups, rows, metrics, matched, notes: groups.flatMap(group => group.notes), seriesWithCopies: entries.filter(entry => entry.metrics.copies > 0).length,
    distinct: entries.reduce((n, entry) => n + entry.distinct, 0), targets: groups.filter(group => group.metrics.total).length,
    complete: groups.filter(group => group.metrics.total > 0 && group.metrics.owned === group.metrics.total).length };
}
export function nextGoals(groups: readonly SeriesGroup[]) {
  return groups.filter(group => group.metrics.owned > 0 && group.metrics.owned < group.metrics.total).map(group => {
    const existing = new Set(group.notes.map(note => note.denomination));
    return { group, missing: group.series.expected.filter(value => !existing.has(value)).sort(compareDecimals) };
  }).sort((a, b) => a.missing.length - b.missing.length || b.group.metrics.owned - a.group.metrics.owned || de.compare(a.group.series.name, b.group.series.name));
}
export function newNotePath(seriesId: string, denomination: string) {
  return `/neu?${new URLSearchParams({ serie: seriesId, nennwert: denomination })}`;
}
