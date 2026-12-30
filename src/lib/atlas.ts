import world from '../data/atlas-world.json' with { type: 'json' };
import { de, labelKey, sumMetrics } from './model.ts';
import type { CountryGroup, SeriesGroup } from './model.ts';

export const WORLD_WIDTH = 1040;
export const WORLD_HEIGHT = 478;
export const worldGrid = world.grid;
export const worldPolys = world.polys;
export const worldPoints: Readonly<Record<string, readonly number[]>> = world.points;
export const worldShapes = new Set(worldPolys.map(([code]) => code));
const deRegions = new Intl.DisplayNames(['de'], { type: 'region', fallback: 'none' });
const enRegions = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
const display: Readonly<Record<string, string>> = { HK: 'Hongkong', MO: 'Macau', US: 'USA', GB: 'Vereinigtes Königreich', XK: 'Kosovo', TR: 'Türkei' };
export function areaName(code: string) { return display[code] ?? deRegions.of(code) ?? code; }
function geoKey(value: string) {
  return labelKey(value).replace(/[‘’]/gu, "'").replace(/[‐‑–—]/gu, '-');
}
const blocked = new Set(['kongo', 'congo', 'korea', 'großbritannien / nordirland', 'palestine and israel']);
const inverse = new Map<string, string | null>();
function register(code: string, text: string | undefined) {
  if (!text) return;
  const key = geoKey(text);
  if (blocked.has(key)) return;
  inverse.set(key, inverse.has(key) && inverse.get(key) !== code ? null : code);
}
// Exact names and reviewed aliases only. No matching from currency, acquisition notes or substrings.
for (const code of world.codes) {
  register(code, deRegions.of(code)); register(code, enRegions.of(code)); register(code, display[code]);
}
const aliases: Readonly<Record<string, readonly string[]>> = {
  DE: ['Deutsch'],
  US: ['Vereinigte Staaten von Amerika', 'United States of America', 'U.S.A.'],
  GB: ['Großbritannien', 'Great Britain', 'UK'], CZ: ['Tschechische Republik', 'Czech Republic'],
  MD: ['Republik Moldau', 'Republik Moldova', 'Moldawien'], MK: ['North Macedonia'],
  CD: ['DR Kongo', 'Demokratische Republik Kongo', 'DR Congo'], CG: ['Republic of the Congo', 'Republik Kongo', 'Republik Kongo (Brazzaville)'],
  KR: ['Republik Korea', 'Südkorea'], KP: ['Nordkorea'], CI: ["Côte d'Ivoire", 'Elfenbeinküste', 'Ivory Coast'],
  HK: ['Hong Kong', 'Sonderverwaltungsregion Hongkong'], MO: ['Macao'], FO: ['Färöer-Inseln'],
  TW: ['Republik China (Taiwan)'], VA: ['Vatikan', 'Vatikanstadt'], XK: ['Kosova'],
  NZ: ['Aotearoa'], TL: ['Osttimor', 'Timor-Leste'], SZ: ['Eswatini'],
  MM: ['Myanmar'], LA: ['Laos'], VN: ['Viet Nam'], RU: ['Russische Föderation'],
};
for (const [code, names] of Object.entries(aliases)) names.forEach(name => register(code, name));

const sharedOrHistorical = new Set([
  'euroraum', 'eurozone', 'euro-raum', 'euro area', 'währungsunion', 'curaçao und sint maarten',
  'ostkaribische währungsunion (eccb)', 'pazifischer cfp-franc-raum',
  'westafrikanische währungsunion (bceao)', 'zentralafrikanische währungsunion (beac)',
  'ddr', 'deutsche demokratische republik', 'deutsches reich', 'udssr', 'sowjetunion',
  'tschechoslowakei', 'jugoslawien', 'niederländische antillen',
].map(geoKey));
const scotland = { id: 'region:GB-SCT', label: 'Schottland', location: [510.9, 50.5] };
const northernIreland = { id: 'region:GB-NIR', label: 'Nordirland', location: [505.2, 56.4] };
const regionalPoints = new Map([
  ['schottland', scotland], ['scotland', scotland],
  ['nordirland', northernIreland], ['northern ireland', northernIreland],
]);
export function issueArea(country: string) {
  const key = geoKey(country);
  const code = inverse.get(key) ?? undefined;
  const region = regionalPoints.get(key);
  if (region) return { ...region, code: undefined, known: true };
  const location = code ? worldPoints[code] : undefined;
  return code ? { id: `iso:${code}`, code, label: areaName(code), location, known: true } :
    { id: `text:${key}`, code: undefined, label: country, location, known: sharedOrHistorical.has(key) };
}
export type AtlasArea = ReturnType<typeof issueArea> & {
  originals: string[];
  series: SeriesGroup[];
  metrics: CountryGroup['metrics'];
};
const mapCodes = new Set(world.codes);
export function atlasMapArea(code: string): AtlasArea | undefined {
  const location = worldPoints[code];
  if (!location || !mapCodes.has(code)) return undefined;
  return { id: `iso:${code}`, code, label: areaName(code), location, known: true, originals: [], series: [], metrics: sumMetrics([]) };
}
export function atlasAreas(countries: readonly CountryGroup[]): AtlasArea[] {
  const grouped = new Map<string, { area: ReturnType<typeof issueArea>; originals: string[]; series: SeriesGroup[] }>();
  for (const country of countries) {
    if (!country.metrics.copies) continue;
    const area = issueArea(country.label);
    let group = grouped.get(area.id);
    if (!group) { group = { area, originals: [], series: [] }; grouped.set(area.id, group); }
    group.originals.push(country.label);
    for (const currency of country.currencies) group.series.push(...currency.series.filter(item => item.notes.length > 0));
  }
  return Array.from(grouped.values(), ({ area, originals, series }) => ({ ...area, originals, series, metrics: sumMetrics(series) }))
    .sort((a, b) => de.compare(a.label, b.label));
}
export function matchesArea(area: AtlasArea, query: string) {
  const key = geoKey(query);
  return !key || geoKey(area.label).includes(key) || area.originals.some(name => geoKey(name).includes(key))
    || (!!area.code && (geoKey(enRegions.of(area.code) ?? '').includes(key) || key === area.code.toLowerCase()))
    || issueArea(query).id === area.id;
}
export type Camera = { x: number; y: number; zoom: number };
export const overview: Camera = { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2, zoom: 1 };
export function mapCamera(x: number, y: number, zoom: number): Camera {
  const scale = Math.max(1, Math.min(7, zoom));
  const halfW = WORLD_WIDTH / 2 / scale, halfH = WORLD_HEIGHT / 2 / scale;
  return { zoom: scale, x: Math.max(halfW, Math.min(WORLD_WIDTH - halfW, x)), y: Math.max(halfH, Math.min(WORLD_HEIGHT - halfH, y)) };
}
type FocusPoint = { x: number; y: number };

// Choose the scale from the rendered map width, not the screen or device name.
export function initialAtlasZoom(width: number): number {
  if (!Number.isFinite(width) || width <= 0) return 1;
  return 1 + 2 * Math.max(0, Math.min(1, (1080 - width) / 740));
}

export function initialAtlasCamera(areas: readonly Pick<AtlasArea, 'code' | 'location' | 'metrics'>[], width: number): Camera {
  const zoom = initialAtlasZoom(width);
  if (zoom === 1) return overview;
  const points: FocusPoint[] = [];
  const seen = new Set<string>();
  for (const { code, location, metrics } of areas) {
    if (!code || seen.has(code) || !worldShapes.has(code) || !location || metrics.copies <= 0) continue;
    const [x, y] = location;
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > WORLD_WIDTH || y < 0 || y > WORLD_HEIGHT) continue;
    seen.add(code);
    points.push({ x, y });
  }
  if (!points.length) return overview;
  points.sort((a, b) => a.y - b.y || a.x - b.x);

  const hw = WORLD_WIDTH / zoom / 2, hh = WORLD_HEIGHT / zoom / 2;
  const minX = hw, maxX = WORLD_WIDTH - hw, minY = hh, maxY = WORLD_HEIGHT - hh;
  const epsilon = 1e-8;
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

  // Largest number of country anchors in a fixed-size rectangle. Moving its
  // left edge to the leftmost included point (or a map boundary) keeps the set
  // visible. For each such x, a sliding y window scores all feasible bands.
  function bestFrame(margin: number) {
    const hx = hw * (1 - margin), hy = hh * (1 - margin);
    const usable = points.filter(({ x, y }) => x >= minX - hx - epsilon && x <= maxX + hx + epsilon && y >= minY - hy - epsilon && y <= maxY + hy + epsilon);
    const xs = new Set(usable.map(point => clamp(point.x + hx, minX, maxX)));
    let count = 0, distance = Infinity, camera = overview;
    for (const x of xs) {
      const band = usable.filter(point => Math.abs(point.x - x) <= hx + epsilon);
      for (let lo = 0, hi = 0; hi < band.length; hi++) {
        while (lo < hi && band[hi].y - band[lo].y > hy * 2 + epsilon) lo++;
        const size = hi - lo + 1;
        if (size < count) continue;
        const y = clamp((band[lo].y + band[hi].y) / 2, minY, maxY);
        // Tie-break: region closer to the center of the underlying world map.
        const score = Math.hypot((x - overview.x) / hw, (y - overview.y) / hh);
        if (size > count || score < distance) { count = size; distance = score; camera = { x, y, zoom }; }
      }
    }
    return { count, camera };
  }

  // Give the winning group breathing room, without dropping any countries to
  // gain it or changing the selected zoom. Also centers a one-country album.
  const full = bestFrame(0);
  let camera = full.camera, low = 0, high = 1;
  for (let step = 0; step < 12; step++) {
    const margin = (low + high) / 2;
    const next = bestFrame(margin);
    if (next.count === full.count) { low = margin; camera = next.camera; }
    else high = margin;
  }
  return camera;
}

export function albumAreaPath(id: string) { return `/?${new URLSearchParams({ gebiet: id })}`; }

/** The map is the entry point for the catalog, including historical issuers. */
export function atlasCatalogPath(country?: string) {
  return `/karte?${new URLSearchParams(country ? { gebiet: issueArea(country).id } : { alle: '1' })}`;
}
