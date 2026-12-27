import test from 'node:test';
import assert from 'node:assert/strict';
import { collectYears, decadeOf, pickedPair, printYear } from '../src/lib/chronology.ts';

test('Zeitstrahl sortiert Druckjahre numerisch und rät keine fehlenden Jahre', () => {
  const entries = [{ id: 'e', year: 2002 }, { id: 'x' }, { id: 'a', year: 1908 }, { id: 'b', year: 1908 }, { id: 'bad', year: 0 }];
  const groups = collectYears(entries);
  assert.deepEqual(groups.map(([year, rows]) => [year, rows.map(row => row.id)]), [[1908, ['a','b']], [2002,['e']], [undefined,['x','bad']]]);
  assert.equal(decadeOf(1999), 1990);
  assert.equal(decadeOf(2000), 2000);
  assert.equal(decadeOf(1), 0);
  assert.equal(decadeOf(undefined), undefined);
  assert.equal(printYear(1.2), undefined);
});

test('A/B-Auswahl funktioniert über Filtergrenzen, ohne Duplikate und mit höchstens zwei Scheinen', () => {
  assert.deepEqual(pickedPair([], 'a'), ['a']);
  assert.deepEqual(pickedPair(['a'], 'b'), ['a','b']);
  assert.deepEqual(pickedPair(['a','b'], 'c'), ['b','c']);
  assert.deepEqual(pickedPair(['a','b'], 'a'), ['b']);
});
