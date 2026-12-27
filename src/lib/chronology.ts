export function pickedPair(current: readonly string[], id: string): string[] {
  if (current.includes(id)) return current.filter(value => value !== id);
  return [...current.slice(-1), id];
}
export function printYear(year?: number): number | undefined {
  return year !== undefined && Number.isInteger(year) && year >= 1 && year <= 9999 ? year : undefined;
}
export function decadeOf(year?: number) {
  const value = printYear(year);
  return value === undefined ? undefined : Math.floor(value / 10) * 10;
}
export function collectYears<T extends { year?: number }>(rows: readonly T[]) {
  const groups = new Map<number | undefined, T[]>();
  for (const row of rows) {
    const year = printYear(row.year);
    if (!groups.has(year)) groups.set(year, []);
    groups.get(year)!.push(row);
  }
  return [...groups].sort(([a], [b]) => (a ?? Infinity) - (b ?? Infinity));
}

export type Comparison = [string, string];
export function edgePair<T extends { id: string; year?: number }>(items: readonly T[]): Comparison {
  const known = items.filter(item => printYear(item.year) !== undefined).sort((a, b) => a.year! - b.year!);
  if (known.length > 1) return [known[0].id, known[known.length - 1].id];
  const first = known[0] ?? items[0];
  return [first?.id ?? '', items.find(item => item.id !== first?.id)?.id ?? ''];
}
export function toggleComparison(pair: Comparison, id: string): Comparison {
  if (pair[0] === id) return ['', pair[1]];
  if (pair[1] === id) return [pair[0], ''];
  return pair[0] ? [pair[0], id] : [id, pair[1]];
}
