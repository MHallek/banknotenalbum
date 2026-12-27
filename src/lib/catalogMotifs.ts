import { catalogById, referenceForSeries } from './catalog.ts';
import { banknoteProfile } from './catalogProfiles.ts';
import type { MotifLookup } from './motifs.ts';

export const catalogMotif: MotifLookup = (series, value, side) => {
  const ref = referenceForSeries(series);
  if (ref?.kind !== 'catalog' || ref.coverage === 'overview' || !ref.values.includes(value)) return undefined;
  const entry = catalogById(ref.catalogId);
  if (!entry || entry.kind === 'overview' || !entry.expected.includes(value)) return undefined;
  const profile = banknoteProfile(entry.id, value);
  const text = profile?.[side]?.trim();
  return text && profile ? { text, source: profile.references[0] } : undefined;
};
