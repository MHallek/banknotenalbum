export type SeriesIdentity = { country: string; currency: string; name: string };
export type SeriesReference = { values: string[] } & (
  { kind: 'manual' } | { kind: 'catalog'; catalogId: string; coverage: 'entry' | 'partial' | 'overview'; source: string }
);
export type SeriesArchive = { baseline?: string[]; reference?: SeriesReference };
export type Series = SeriesIdentity & { id: string; key: string; expected: string[]; archive?: SeriesArchive };
export type LiveSeries = Series & { edit_token: string };

export type Note = {
  id: string;
  seriesId: string;
  denomination: string; // Exakter Dezimalstring, z. B. "0.5" oder "500000".
  year?: number;
  serial?: string;
  originNote?: string;
  tags?: string[];
  favorite?: boolean;
  purchaseCents?: number;
  location?: string;
  lentTo?: string;
  insurance?: string;
  grade?: 'UNC';
  deletedAt?: string;
  // Nur zur verlustfreien Übernahme alter Einträge und Backups; nicht mehr in der UI.
  widthMm?: string;
  heightMm?: string;
  frontMotif?: string;
  frontNote?: string;
  backMotif?: string;
  backNote?: string;
  eurCents?: number;
  condition?: number;
};
export const sides = ['front', 'back'] as const;
export type Side = typeof sides[number];
export type Photos = { noteId: string } & Partial<Record<Side, Blob>>;
export type PhotoChanges = Partial<Record<Side, Blob | null>>;
export type Snapshot = { series: Series[]; notes: Note[]; photos: Photos[] };

export const TEXT_LIMIT = 120;
export const NOTE_LIMIT = 2000;
export const MAX_EXPECTED = 250;
export const MAX_EUR_CENTS = 99_999_999_999;
export const de = new Intl.Collator('de-DE', { numeric: true, sensitivity: 'base' });
const integerFormat = new Intl.NumberFormat('de-DE');

export function clean(value: string) {
  return value.trim().normalize('NFC').replace(/\s+/gu, ' ');
}
export function labelKey(value: string) {
  return clean(value).toLocaleLowerCase('de-DE');
}
export function seriesKey(value: SeriesIdentity) {
  return JSON.stringify([labelKey(value.country), labelKey(value.currency), labelKey(value.name)]);
}
export function checkedIdentity(value: SeriesIdentity): SeriesIdentity {
  const out = { country: clean(value.country), currency: clean(value.currency), name: clean(value.name) };
  if (Object.values(out).some(label => !label || label.length > TEXT_LIMIT)) {
    throw new Error('Bitte gib Land, Währung/Epoche und Serie an (jeweils bis zu 120 Zeichen).');
  }
  return out;
}

export function decimal(raw: string, label = 'Nennwert') {
  const match = /^(\d{1,16})(?:[.,](\d{1,6}))?$/.exec(raw.trim());
  if (!match) throw new Error(`${label}: Bitte eine positive Zahl ohne Tausendertrennzeichen eingeben.`);
  const whole = match[1].replace(/^0+(?=\d)/, '');
  const fraction = (match[2] ?? '').replace(/0+$/, '');
  if (whole === '0' && !fraction) throw new Error(`${label} muss größer als null sein.`);
  return fraction ? `${whole}.${fraction}` : whole;
}
export function compareDecimals(a: string, b: string) {
  const [x, xf = ''] = a.split('.');
  const [y, yf = ''] = b.split('.');
  if (x.length !== y.length) return x.length - y.length;
  if (x !== y) return x < y ? -1 : 1;
  return xf === yf ? 0 : xf < yf ? -1 : 1;
}
export function formatDenomination(value: string) {
  const [whole, fraction] = value.split('.');
  return `${integerFormat.format(BigInt(whole))}${fraction ? ',' + fraction : ''}`;
}
export function parseSlots(raw: string) {
  const numbers = raw.split(/[;\n]|,\s+/).map(part => part.trim()).filter(Boolean);
  if (numbers.length > MAX_EXPECTED) throw new Error(`Pro Serie sind bis zu ${MAX_EXPECTED} Nominale möglich.`);
  return [...new Set(numbers.map(value => decimal(value, `Nominal „${value}“`)))].sort(compareDecimals);
}
export function parseEur(raw: string) {
  if (!raw.trim()) return undefined;
  const match = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(raw.trim());
  if (!match) throw new Error('EUR-Wert: Bitte einen nicht negativen Betrag mit bis zu zwei Nachkommastellen eingeben.');
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}
export function formatEur(cents: number | bigint) {
  const n = BigInt(cents);
  const amount = n < 0n ? -n : n;
  return `${n < 0n ? '−' : ''}${integerFormat.format(amount / 100n)},${(amount % 100n).toString().padStart(2, '0')} €`;
}

function searchable(value: string) {
  return value.toLocaleLowerCase('de-DE').replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '');
}
export function countryLetter(country: string) {
  const first = searchable(country).charAt(0).toUpperCase();
  return /^[A-Z]$/.test(first) ? first : '#';
}
export function matchesNote(note: Note, series: Series, query: string) {
  const text = searchable([series.country, series.currency, series.name, note.year, note.serial,
    note.originNote, note.frontMotif, note.backMotif, note.frontNote, note.backNote, note.denomination,
    formatDenomination(note.denomination)].join(' '));
  return searchable(query).trim().split(/\s+/u).every(token => text.includes(token));
}

export type Metrics = { owned: number; total: number; copies: number; valued: number; cents: bigint };
export type SeriesGroup = { series: Series; notes: Note[]; metrics: Metrics };
export type CurrencyGroup = { key: string; label: string; series: SeriesGroup[]; metrics: Metrics };
export type CountryGroup = { key: string; label: string; currencies: CurrencyGroup[]; metrics: Metrics };
function zero(): Metrics { return { owned: 0, total: 0, copies: 0, valued: 0, cents: 0n }; }
export function sumMetrics(items: readonly { metrics: Metrics }[]) {
  return items.reduce((sum, { metrics: m }) => ({
    owned: sum.owned + m.owned, total: sum.total + m.total, copies: sum.copies + m.copies,
    valued: sum.valued + m.valued, cents: sum.cents + m.cents,
  }), zero());
}
export function measureSeries(series: Series, notes: readonly Note[]): Metrics {
  const ownedValues = new Set(notes.map(note => note.denomination));
  const values = notes.flatMap(note => note.eurCents === undefined ? [] : [note.eurCents]);
  return {
    owned: series.expected.filter(value => ownedValues.has(value)).length,
    total: series.expected.length,
    copies: notes.length,
    valued: values.length,
    cents: values.reduce((sum, value) => sum + BigInt(value), 0n),
  };
}
export function groupCollection(series: readonly Series[], notes: readonly Note[]): CountryGroup[] {
  const bySeries = new Map<string, Note[]>();
  for (const note of notes) {
    const existing = bySeries.get(note.seriesId);
    if (existing) existing.push(note); else bySeries.set(note.seriesId, [note]);
  }
  const countries = new Map<string, CountryGroup>();
  const currencies = new Map<string, CurrencyGroup>();
  const ordered = [...series].sort((a, b) => de.compare(a.country, b.country)
    || de.compare(a.currency, b.currency) || de.compare(a.name, b.name));
  for (const item of ordered) {
    const countryKey = labelKey(item.country);
    let country = countries.get(countryKey);
    if (!country) {
      country = { key: countryKey, label: item.country, currencies: [], metrics: zero() };
      countries.set(countryKey, country);
    }
    const currencyKey = JSON.stringify([countryKey, labelKey(item.currency)]);
    let currency = currencies.get(currencyKey);
    if (!currency) {
      currency = { key: currencyKey, label: item.currency, series: [], metrics: zero() };
      currencies.set(currencyKey, currency);
      country.currencies.push(currency);
    }
    const copies = (bySeries.get(item.id) ?? []).sort((a, b) => compareDecimals(a.denomination, b.denomination)
      || (a.year ?? 0) - (b.year ?? 0));
    currency.series.push({ series: item, notes: copies, metrics: measureSeries(item, copies) });
  }
  for (const country of countries.values()) {
    for (const currency of country.currencies) currency.metrics = sumMetrics(currency.series);
    country.metrics = sumMetrics(country.currencies);
  }
  return [...countries.values()];
}

export function albumSlots(group: SeriesGroup, search = '') {
  const lots = new Map<string, Note[]>();
  const filtering = Boolean(search.trim());
  if (!filtering) group.series.expected.forEach(value => lots.set(value, []));
  for (const note of group.notes) {
    if (filtering && !matchesNote(note, group.series, search)) continue;
    const lot = lots.get(note.denomination);
    if (lot) lot.push(note); else lots.set(note.denomination, [note]);
  }
  return [...lots].sort(([a], [b]) => compareDecimals(a, b));
}
