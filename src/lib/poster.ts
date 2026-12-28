import { compareDecimals, de } from './model.ts';
import type { CountryGroup, Note, Series, Side } from './model.ts';

export type PosterSort = 'country' | 'year' | 'denomination' | 'value';
export type PosterEntry = { note: Note; series: Series; paired: boolean };

export function buildPoster(countries: readonly CountryGroup[], photoRefs: readonly { note_id: string; side: Side }[]) {
  const photos = new Map<string, number>();
  for (const { note_id, side } of photoRefs) photos.set(note_id, (photos.get(note_id) ?? 0) | (side === 'front' ? 1 : 2));
  return countries.flatMap(country => country.currencies.flatMap(currency => currency.series.flatMap(({ series, notes }) =>
    notes.filter(note => !note.deletedAt && photos.has(note.id)).map(note => ({ note, series, paired: photos.get(note.id) === 3 })),
  )));
}

function byCountry(a: PosterEntry, b: PosterEntry) {
  return de.compare(a.series.country, b.series.country) || de.compare(a.series.currency, b.series.currency)
    || de.compare(a.series.name, b.series.name) || compareDecimals(a.note.denomination, b.note.denomination)
    || a.note.id.localeCompare(b.note.id);
}

export function sortPoster(entries: readonly PosterEntry[], mode: PosterSort) {
  return [...entries].sort((a, b) => {
    if (mode === 'year') {
      const byYear = (a.note.year ?? Infinity) - (b.note.year ?? Infinity);
      if (byYear) return byYear;
    }
    if (mode === 'value') {
      const byValue = (b.note.eurCents ?? -Infinity) - (a.note.eurCents ?? -Infinity);
      if (byValue) return byValue;
    }
    if (mode === 'denomination') {
      const byDenomination = de.compare(a.series.currency, b.series.currency) || compareDecimals(a.note.denomination, b.note.denomination);
      if (byDenomination) return byDenomination;
    }
    return byCountry(a, b);
  });
}

export const POSTER_TURN_MS = 1500;
export const POSTER_TILE_MS = 740;
export function makePosterTurnPlan(ids: readonly string[], random = Math.random) {
  const order = [...new Set(ids)];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return new Map(order.map((id, i) => [id, Math.round(i * (POSTER_TURN_MS - POSTER_TILE_MS) / Math.max(1, order.length - 1))]));
}
