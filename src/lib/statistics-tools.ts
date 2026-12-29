import { bucket, UNKNOWN } from './analytics';
import { catalog, catalogCollectionIndex, matchingCatalogSeries, searchCatalog } from './catalog';
import { printYear } from './chronology';
import { compareDecimals, de } from './model';
import type { PhotoRef } from './collection-tools';
import type { Note, SeriesGroup } from './model';

export const qualityLabels = { year: 'ohne Druckjahr', condition: 'ohne Zustand', value: 'ohne Wert', photo: 'ohne Foto' } as const;
export type Quality = keyof typeof qualityLabels;

export function dataQuality(notes: readonly Note[], photos: readonly PhotoRef[]): Record<Quality, Note[]> {
  const photographed = new Set(photos.map(photo => photo.note_id));
  return {
    year: notes.filter(note => bucket(note, 'decade') === UNKNOWN),
    condition: notes.filter(note => bucket(note, 'condition') === UNKNOWN),
    value: notes.filter(note => bucket(note, 'value') === UNKNOWN),
    photo: notes.filter(note => !photographed.has(note.id)),
  };
}

export function biggestGaps(groups: readonly SeriesGroup[], started: boolean) {
  return groups.filter(({ metrics }) => metrics.total > metrics.owned && (!started || metrics.owned > 0))
    .map(group => {
      const owned = new Set(group.notes.map(note => note.denomination));
      return { group, missing: group.series.expected.filter(value => !owned.has(value)).sort(compareDecimals) };
    }).sort((a, b) => b.missing.length - a.missing.length || b.group.metrics.owned - a.group.metrics.owned
      || de.compare(a.group.series.name, b.group.series.name));
}

export function catalogCoverage(groups: readonly SeriesGroup[], area = '') {
  const entries = (area ? searchCatalog({ country: area }) : catalog).filter(entry => entry.kind !== 'overview');
  const index = catalogCollectionIndex(groups.map(group => group.series));
  const bySeries = new Map(groups.map(group => [group.series.id, group.notes]));
  let owned = 0, total = 0;
  for (const entry of entries) {
    total += entry.expected.length;
    const match = matchingCatalogSeries(entry, index);
    const values = new Set((match ? bySeries.get(match.id) : undefined)?.map(note => note.denomination));
    owned += entry.expected.filter(value => values.has(value)).length;
  }
  return { owned, total };
}

function quantile(sorted: readonly number[], p: number) {
  const index = (sorted.length - 1) * p;
  const low = Math.floor(index);
  return sorted[low] + (sorted[Math.ceil(index)] - sorted[low]) * (index - low);
}
export function extraMetrics(notes: readonly Note[]) {
  const years = notes.flatMap(note => { const y = printYear(note.year); return y === undefined ? [] : [y]; }).sort((a, b) => a - b);
  const costs = notes.flatMap(note => note.eurCents === undefined ? [] : [note.eurCents]).sort((a, b) => a - b);
  return {
    years: years.length ? { oldest: years[0], newest: years[years.length - 1], median: quantile(years, .5), count: years.length } : undefined,
    value: costs.length ? { median: Math.round(quantile(costs, .5)), count: costs.length,
      q1: costs.length >= 4 ? Math.round(quantile(costs, .25)) : undefined,
      q3: costs.length >= 4 ? Math.round(quantile(costs, .75)) : undefined } : undefined,
  };
}

export type Visit = { copies: number; series: number; goal: number | null; cents: string | null; at: number };
export function previousVisit(key: string): Visit | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null') as Visit | null;
    if (v && Number.isSafeInteger(v.copies) && v.copies >= 0 && Number.isSafeInteger(v.series) && v.series >= 0
      && (v.goal === null || (Number.isInteger(v.goal) && v.goal >= 0 && v.goal <= 100))
      && (v.cents === null || (typeof v.cents === 'string' && /^\d{1,30}$/.test(v.cents)))
      && Number.isSafeInteger(v.at) && v.at > 0) return v;
  } catch { /* Der Browser kann Gerätespeicher sperren. */ }
  return undefined;
}

export function localDay(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
