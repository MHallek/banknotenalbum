import { countryFacts } from './country-facts.ts';
import { banknoteProfile } from './catalogProfiles.ts';
import { de, formatDenomination } from './model.ts';

type Preview = { detail: string; example?: string; source?: { name: string; url: string } };
const cache = new Map<string, Preview>();
export function atlasPreview(areaId: string): Preview {
  const saved = cache.get(areaId);
  if (saved) return saved;
  const entries = countryFacts(areaId)?.entries ?? [];
  for (const entry of [...entries.filter(entry => entry.kind === 'regular'), ...entries.filter(entry => entry.kind !== 'regular')]) {
    for (const value of entry.expected) {
      const profile = banknoteProfile(entry.id, value);
      const motif = profile?.front || profile?.back;
      if (!profile || !motif) continue;
      const side = profile.front ? 'Vorderseite' : 'Rückseite';
      const result = { example: `${formatDenomination(value)} ${entry.code || entry.currency} · ${entry.name}`, detail: `${side}: ${motif}`, source: profile.references[0] };
      cache.set(areaId, result);
      return result;
    }
  }
  const currencies = [...new Set(entries.map(entry => entry.currency))].sort(de.compare);
  const result = { detail: currencies.length ? `Im Katalog: ${currencies.slice(0, 3).join(', ')}${currencies.length > 3 ? ' und weitere Währungen' : ''}.` : 'Noch keine Banknoteninfos im Weltkatalog.' };
  // Only cache known catalog areas and never retain arbitrary names from private collections.
  if (entries.length) cache.set(areaId, result);
  return result;
}
