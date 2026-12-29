import { catalogById, referenceForSeries } from './catalog.ts';
import type { CatalogEntry } from './catalog.ts';
import type { Side } from './model.ts';
import { banknoteProfile } from './catalogProfiles.ts';
import { depictions } from './motif-depiction-data.ts';
import { normalizedMotif } from './motif-vocabulary.ts';
import type { MotifLookup } from './motifs.ts';

const sources = {
  ecb: { name: 'Europäische Zentralbank · Sicherheitsmerkmale', url: 'https://www.ecb.europa.eu/euro/banknotes/current/security/html/index.de.html' },
  chile: { name: 'Banco Central de Chile · Nueva familia de billetes', url: 'https://hdl.handle.net/20.500.12580/3973' },
  egypt10: { name: 'International Bank Note Society · 10 Pfund', url: 'https://www.theibns.org/joomla/index.php?option=com_content&view=article&id=870&catid=13&Itemid=51' },
  egypt20: { name: 'International Bank Note Society · 20 Pfund', url: 'https://www.theibns.org/joomla/index.php?option=com_content&view=article&id=922&catid=13&Itemid=51' },
} as const;
// Exact aliases for established hand-entered design names. No inference from denomination, year or currency alone.
const aliases = new Map<string, string>();
const key = (country: string, currency: string, series: string) => [country, currency, series].map(normalizedMotif).join('|');
function register(id: string, countries: string[], currencies: string[], names: string[]) {
  for (const c of countries) for (const u of currencies) for (const n of names) aliases.set(key(c, u, n), id);
}
register('cl:2009', ['Chile'], ['Chilenischer Peso', 'Chilenische Pesos', 'CLP', 'Peso chileno'],
  ['Nueva Familia de Billetes', 'Nueva Familia de Billetes (2009-2011)', 'Persönlichkeiten und Landschaften (2009–2011)']);
register('eg:polymer', ['Ägypten', 'Aegypten', 'Egypt'], ['Ägyptisches Pfund', 'Aegyptisches Pfund', 'EGP', 'Egyptian Pound'],
  ['Polymerausgaben (10 und 20 Pfund)']);
register('de:bbk3', ['Deutschland', 'Germany', 'Deutsch'], ['Deutsche Mark', 'D-Mark', 'DM', 'DEM'], ['BBK3', 'BBK III', 'BBK3 (ab 1990)']);
register('eur:first', ['Euroraum', 'Deutschland', 'Deutsch'], ['Euro', 'EUR'], ['1. Serie', 'Serie 1', 'Serie 1 (2002)']);
register('eur:europa', ['Euroraum', 'Deutschland', 'Deutsch'], ['Euro', 'EUR'], ['2. Serie', 'Serie 2', 'Europa-Serie', 'Serie 2 (Europa-Serie)']);

export const catalogMotif: MotifLookup = (series, value, side) => {
  const ref = referenceForSeries(series);
  if (ref && (ref.kind !== 'catalog' || ref.coverage === 'overview' || !ref.values.includes(value))) return undefined;
  const entry = catalogById(ref?.catalogId ?? aliases.get(key(series.country, series.currency, series.name)) ?? null);
  return catalogMotifForEntry(entry, value, side);
};

export function catalogMotifForEntry(entry: CatalogEntry | undefined, value: string, side: Side) {
  if (!entry || entry.kind === 'overview' || !entry.expected.includes(value)) return undefined;
  const profile = banknoteProfile(entry.id, value);
  const depiction = depictions.get(entry.id)?.get(value)?.[side];
  const text = depiction?.text ?? profile?.[side]?.trim();
  if (!text) return undefined;
  const source = depiction?.source ? sources[depiction.source] : profile?.references[0];
  return { text, source, evidence: depiction?.people };
};
