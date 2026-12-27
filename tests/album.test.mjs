import test from 'node:test';
import assert from 'node:assert/strict';
import { albumSlots, checkedIdentity, compareDecimals, countryLetter, decimal, formatEur, groupCollection,
  matchesNote, parseEur, parseSlots, seriesKey, sumMetrics } from '../src/lib/model.ts';
import { decodeBackup, encodeBackup, readBackupFile } from '../src/lib/backup.ts';
import starter from '../src/starter-data.json' with { type: 'json' };

const identity = { country: 'Deutschland', currency: 'Deutsche Mark', name: 'BBK3' };
const seriesWith = (id, expected, overrides = {}) => {
  const labels = { ...identity, ...overrides };
  return { ...labels, id, key: seriesKey(labels), expected };
};
const notesFor = (seriesId, ...denominations) => denominations.map((denomination, n) => ({ id: `${seriesId}-${n}`, seriesId, denomination }));
const fixture = () => ({ format: 'banknotenalbum', version: 1,
  series: [seriesWith('s1', ['5', '10'])], notes: [{ ...notesFor('s1', '5')[0], condition: 0, eurCents: 0, frontMotif: 'Carl Friedrich Gauß' }], photos: [] });
const tinyWebP = 'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==';

test('Nennwerte bleiben auch mit Nachkommastellen und großen Zahlen exakt', () => {
  assert.equal(decimal(' 0005,00 '), '5');
  assert.equal(decimal('0,50'), '0.5');
  assert.equal(decimal('9999999999999999'), '9999999999999999');
  assert.deepEqual(['0.5', '1.5', '1.007', '100000', '5', '1.51'].sort(compareDecimals), ['0.5','1.007','1.5','1.51','5','100000']);
  for (const invalid of ['', '0', '-2', '2 000', '2.000,00', '1e3']) assert.throws(() => decimal(invalid));
});

test('Soll-Nominale akzeptieren deutsche Dezimalzahlen und übliche Listentrenner', () => {
  assert.deepEqual(parseSlots('20; 5, 10\n0,50; 10.0'), ['0.5', '5', '10', '20']);
  assert.deepEqual(parseSlots(' '), []);
  assert.throws(() => parseSlots('5; ABC'));
});

test('Leerer EUR-Wert und null Cent sind verschieden', () => {
  assert.equal(parseEur(' '), undefined);
  assert.equal(parseEur('0,00'), 0);
  assert.equal(parseEur('12,5'), 1250);
  assert.equal(formatEur(123456n), '1.234,56 €');
  assert.throws(() => parseEur('12,123'));
});

test('Serienidentität nutzt Land und Währung; A–Z berücksichtigt Umlaute', () => {
  assert.equal(seriesKey(identity), seriesKey({ ...identity, country: ' DEUTSCHLAND  ' }));
  assert.notEqual(seriesKey(identity), seriesKey({ ...identity, currency: 'Euro' }));
  assert.throws(() => checkedIdentity({ ...identity, currency: ' ' }));
  assert.equal(countryLetter('Österreich'), 'O');
  assert.equal(countryLetter('日本'), '#');
});

test('Mehrfachexemplare werden nicht als zusätzliche Soll-Slots gezählt', () => {
  const rows = [seriesWith('a', ['5', '10']), seriesWith('b', ['1','5','10','20','50','100','200','500'], { currency: 'Euro' }), seriesWith('c', [])].map((row, n) => n === 2 ? { ...row, name: 'Andere', key: seriesKey({ ...row, name: 'Andere' }) } : row);
  const notes = [...notesFor('a', '5', '5', '40'), ...notesFor('b', '1'), ...notesFor('c', '2')];
  notes[0].eurCents = 0; notes[1].eurCents = 1250;
  const grouped = groupCollection(rows, notes);
  assert.deepEqual(sumMetrics(grouped), { owned: 2, total: 10, copies: 5, valued: 2, cents: 1250n });
  assert.equal(grouped[0].currencies.find(group => group.label === 'Euro').metrics.total, 8);
});

test('Album bildet vorhandene, fehlende und zusätzliche Nominale ab; Suche blendet Fehl-Slots aus', () => {
  const series = seriesWith('s1', ['5', '10']);
  const notes = notesFor('s1', '5', '5', '20');
  notes[1].frontMotif = 'Gauß'; notes[1].year = 1992; notes[1].serial = 'AB01';
  const group = { series, notes };
  assert.deepEqual(albumSlots(group).map(([value, copies]) => [value, copies.length]), [['5', 2], ['10', 0], ['20', 1]]);
  assert.deepEqual(albumSlots(group, 'Deutschland GAUSS 1992 ab01'), [['5', [notes[1]]]]);
  assert.equal(matchesNote(notes[1], series, 'bbk3'), true);
});

test('Beispieldaten enthalten 7 + 6 + 8 Soll-Slots und keine Scheine', () => {
  assert.deepEqual(starter.map(x => x.expected.length), [7, 6, 8]);
  assert.equal(starter[0].expected.includes('500'), true);
  assert.equal(starter[1].expected.includes('500'), false);
  for (const row of starter) assert.deepEqual(parseSlots(row.expected.join(';')), row.expected);
});

test('Backup-Daten und optionale Nullwerte bestehen einen Export/Import-Rundlauf', async () => {
  const source = await decodeBackup(fixture());
  const file = new File([await encodeBackup(source)], 'banknotenalbum-test.json');
  assert.deepEqual(await readBackupFile(file), source);
});

test('Backup validiert Schema, IDs, Slot-Dubletten und Referenzen', async () => {
  for (const mutate of [
    data => { data.version = 99; },
    data => { data.notes[0].seriesId = 'missing'; },
    data => { data.series[0].expected.push('5,0'); },
    data => { data.series.push({ ...data.series[0], id: 's2' }); },
    data => { data.notes.push({ ...data.notes[0] }); },
    data => { data.notes[0].condition = 11; },
    data => { data.photos.push({ noteId: 'missing', front: tinyWebP }); },
    data => { data.photos.push({ noteId: data.notes[0].id, front: 'data:image/png;base64,abc' }); },
  ]) {
    const data = fixture(); mutate(data); await assert.rejects(() => decodeBackup(data));
  }
  await assert.rejects(readBackupFile(new File(['{'], 'defekt.json')), /JSON/);
});

test('Backup decodiert eingebettete Fotos und übergibt sie zur Browser-Bildprüfung', async () => {
  const input = fixture();
  input.photos.push({ noteId: input.notes[0].id, back: tinyWebP });
  let count = 0;
  const snapshot = await decodeBackup(input, async blob => {
    count += 1;
    assert.equal(blob.type, 'image/webp');
    assert.equal(Buffer.from(await blob.arrayBuffer()).toString('base64'), tinyWebP.split(',')[1]);
  });
  assert.equal(count, 1);
  assert.equal(snapshot.photos[0].front, undefined);
  assert.ok(snapshot.photos[0].back instanceof Blob);
  await assert.rejects(() => decodeBackup(input, async () => { throw new Error('Fehler beim Decodieren'); }), /Decodieren/);
});
