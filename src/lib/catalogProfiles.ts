import rawProfiles from '../data/banknote-profiles.json' with { type: 'json' };

export type BanknoteProfile = {
  source: string;
  more?: string[];
  issued?: string;
  color?: string;
  material?: string;
  front?: string;
  back?: string;
  detail?: string;
};
export type ProfileSource = { name: string; url: string };
const profiles: { sources: Record<string, ProfileSource>; entries: Record<string, Record<string, BanknoteProfile>> } = rawProfiles;

export function banknoteProfile(seriesId: string, denomination: string) {
  const row = profiles.entries[seriesId]?.[denomination];
  const source = row && profiles.sources[row.source];
  return row && source ? { ...row, references: [source, ...(row.more ?? []).flatMap(key => {
    const extra = profiles.sources[key];
    return extra ? [extra] : [];
  })] } : undefined;
}
export function countSeriesProfiles(seriesId: string, denominations: readonly string[]) {
  return denominations.filter(value => banknoteProfile(seriesId, value)).length;
}
export const profileCount = Object.values(profiles.entries).reduce((count, values) => count + Object.keys(values).length, 0);
