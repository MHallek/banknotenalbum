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
export function albumAreaPath(id: string) { return `/?${new URLSearchParams({ gebiet: id })}`; }
