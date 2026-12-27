import test from 'node:test';
import assert from 'node:assert/strict';
import { collectionSeries, isUnassigned, matchesSeriesScope, noteChoices, reservedSeriesName } from '../src/lib/series-assignment.ts';
import { seriesKey } from '../src/lib/model.ts';
import { decodeBackup, encodeBackup } from '../src/lib/backup.ts';

const labels = { country: 'Deutschland', currency: 'DM', name: 'BBK3' };
function seriesWith(id, override = {}) {
  const identity = { ...labels, ...override };
  return { ...identity, id, key: seriesKey(identity), expected: [] };
}
const normal = seriesWith('series_1');
const pending = seriesWith('unassigned_test', { name: 'Ohne Serie' });
const abroad = seriesWith('series_2', { country: 'Thailand', currency: 'Baht' });
const older = seriesWith('old', { name: 'Ohne Serie', currency: 'Thaler' });
const collection = [normal, pending, abroad, older];
const notes = [
  { id: 'note_a', seriesId: normal.id, denomination: '5', serial: 'A007' },
  { id: 'note_b', seriesId: pending.id, denomination: '0.5', serial: 'B001', frontMotif: 'Schiff' },
  { id: 'note_c', seriesId: abroad.id, denomination: '100' },
  { id: 'note_d', seriesId: older.id, denomination: '20' },
  { id: 'note_unknown', seriesId: 'missing', denomination: '1' },
];
const blank = { country: '', currency: '', name: '' };
const ids = rows => rows.map(row => row.note.id);

test('Nur ohne Serie nutzt die technische Kennung, nicht bloß den Namen', () => {
  assert.equal(isUnassigned(older), false);
  assert.equal(reservedSeriesName('  ohne   SERIE  '), true);
  assert.deepEqual(ids(noteChoices(collection, notes, blank, true, '')), ['note_b']);
});

test('Serienauswahl hält Land und Währung getrennt und sortiert echte Dezimalwerte', () => {
  assert.equal(matchesSeriesScope(pending, {country: ' Deutschland ', currency: 'dm'}), true);
  assert.deepEqual(ids(noteChoices(collection, notes, labels, false, '')), ['note_b','note_a']);
  assert.deepEqual(ids(noteChoices(collection, notes, { ...blank, country: 'Thailand' }, false, '')), ['note_c']);
  assert.deepEqual(ids(noteChoices(collection, notes, blank, false, '0,5 schiff B001')), ['note_b']);
});

test('Leere Ablage ist im Album unsichtbar, normale leere Serien bleiben', () => {
  assert.deepEqual(collectionSeries(collection, []), [normal, abroad, older]);
  assert.deepEqual(collectionSeries(collection, notes), collection);
});

test('Backup behält die Zuordnung zu Ohne Serie und die Schein-ID', async () => {
  const snapshot = { series: [pending], notes: [notes[1]], photos: [] };
  const blob = await encodeBackup(snapshot);
  const restored = await decodeBackup(JSON.parse(await blob.text()));
  assert.equal(isUnassigned(restored.series[0]), true);
  assert.equal(restored.notes[0].seriesId, pending.id);
  assert.equal(restored.notes[0].id, 'note_b');
});
