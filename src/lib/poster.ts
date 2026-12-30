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
export const POSTER_GAP = 3;

function desktopRows(ratios: readonly number[], width: number, target: number) {
  const size = ratios.length;
  const best = new Float64Array(size + 1);
  const next = new Uint32Array(size);
  for (let start = size - 1; start >= 0; start--) {
    let score = Infinity;
    let sum = 0;
    for (let end = start; end < size; end++) {
      sum += ratios[end];
      const count = end - start + 1;
      const available = width - POSTER_GAP * (count - 1);
      if (available <= 0) break;
      const relativeHeight = available / (sum * target);
      const error = count * Math.log(relativeHeight) ** 2 + (count === 1 && size > 2 ? .65 : 0) + best[end + 1];
      if (error < score) { score = error; next[start] = end + 1; }
      if (relativeHeight < .48 && count >= 3) break;
    }
    best[start] = score;
  }
  const ends: number[] = [];
  for (let start = 0; start < size; start = next[start]) ends.push(next[start]);
  return ends;
}

export function layoutPoster(ratios: readonly number[], width: number, viewport: number) {
  const mobile = viewport <= 560;
  const GAP = POSTER_GAP;
  const target = mobile ? Math.max(1, (width - 2 * GAP) / 6) : Math.min(116, Math.max(80, viewport * .07));
  const ends = mobile ? Array.from({ length: Math.ceil(ratios.length / 3) }, (_, row) => Math.min((row + 1) * 3, ratios.length))
    : desktopRows(ratios, width, target);
  const tiles: { left: number; top: number; width: number; height: number }[] = [];
  let top = 0, start = 0, previousHeight = 0;
  for (const end of ends) {
    const count = end - start;
    const gap = Math.min(GAP, width / (2 * count));
    const sum = ratios.slice(start, end).reduce((total, ratio) => total + ratio, 0);
    const fit = (width - gap * (count - 1)) / sum;
    const cap = end === ratios.length && count < 3 ? Math.max(previousHeight, target * (mobile ? 1.28 : 1.45)) : Infinity;
    const height = Math.min(fit, cap);
    let left = 0;
    for (let index = start; index < end; index++) {
      const tileWidth = index === end - 1 && height === fit ? width - left : ratios[index] * height;
      tiles.push({ left, top, width: tileWidth, height });
      left += tileWidth + gap;
    }
    top += height + GAP;
    previousHeight = height;
    start = end;
  }
  return { tiles, height: Math.max(0, top - GAP) };
}

export const POSTER_TILE_MS = 740;
export function makePosterTurnPlan(ids: readonly string[], random = Math.random) {
  const order = [...new Set(ids)];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return new Map(order.map((id, i) => [id, Math.round(i * (POSTER_TURN_MS - POSTER_TILE_MS) / Math.max(1, order.length - 1))]));
}
