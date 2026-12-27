import sprite from '../data/country-flags.webp';
import flags from '../data/country-flags.json';
import { issueArea } from '../lib/atlas';
import './CountryFlag.css';

const tiles = new Map(flags.codes.map((code, index) => [code, index]));
const areaFlags: Readonly<Record<string, string>> = { 'text:euroraum': 'EU', 'text:eurozone': 'EU', 'text:euro-raum': 'EU', 'text:euro area': 'EU', 'region:GB-SCT': 'GB-SCT' };

export function CountryFlag({ country }: { country: string }) {
  const area = issueArea(country);
  const key = area.code ?? areaFlags[area.id];
  const index = key === undefined ? undefined : tiles.get(key);
  if (index === undefined) return <span className="country-flag is-neutral" aria-hidden="true" />;
  return <span className="country-flag" aria-hidden="true" style={{
    backgroundImage: `url(${sprite})`, backgroundSize: `${flags.columns * 100}% ${flags.rows * 100}%`,
    backgroundPosition: `${100 * (index % flags.columns) / (flags.columns - 1)}% ${100 * Math.floor(index / flags.columns) / (flags.rows - 1)}%`,
  }} />;
}
