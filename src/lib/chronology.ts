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
