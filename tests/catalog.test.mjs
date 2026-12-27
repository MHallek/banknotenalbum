import test from 'node:test';
import assert from 'node:assert/strict';
import rows from '../src/data/banknote-catalog.json' with { type: 'json' };
import { checkedIdentity, compareDecimals, decimal, seriesKey } from '../src/lib/model.ts';

const find = id => rows.find(row => row.id === id);

test('Katalog enthält eindeutige Serien mit passenden Feldern und HTTPS-Quellen', () => {
  const ids = new Set();
  const identities = new Set();
  assert.ok(rows.length >= 300);
  for (const row of rows) {
    const key = seriesKey(checkedIdentity(row));
    assert.match(row.id, /^[a-z0-9-]+:[a-z0-9-]+$/);
    assert.ok(!ids.has(row.id), row.id); ids.add(row.id);
    assert.ok(!identities.has(key), key); identities.add(key);
    assert.match(row.code, /^(?:[A-Z]{3})?$/);
    assert.ok(['Afrika', 'Amerika', 'Asien', 'Europa', 'Ozeanien'].includes(row.region));
    assert.ok(['regular', 'historical', 'special', 'partial', 'overview'].includes(row.kind));
    assert.equal(new URL(row.source).protocol, 'https:');
    assert.ok(!('notes' in row) && !('owner_id' in row) && !('photos' in row));
  }
});

test('Nennwerte sind exakte, sortierte, eindeutige Strings', () => {
  for (const { expected, id } of rows) {
    assert.ok(expected.length > 0 && expected.length <= 250, id);
    assert.deepEqual(expected, [...new Set(expected.map(value => decimal(value)))].sort(compareDecimals), id);
  }
});

test('Geteilte Währungsräume, Teilauswahlen, Varianten und Sonderwerte bleiben unterscheidbar', () => {
  assert.equal(find('eur:first').country, 'Euroraum');
  assert.ok(find('eur:first').aliases.includes('Deutschland'));
  assert.ok(find('eur:first').expected.includes('500'));
  assert.ok(!find('eur:europa').expected.includes('500'));
  assert.ok(!find('jp:f').expected.includes('2000'));
  assert.ok(find('jp:d').expected.includes('2000'));
  assert.equal(find('ca:vertical').kind, 'partial');
  assert.equal(find('mx:g-independence').kind, 'special');
  assert.ok(!find('mx:g').expected.includes('20'));
  assert.ok(find('bs:evolution').expected.includes('0.5'));
  assert.equal(rows.filter(row => row.id.startsWith('hk:') && row.id.endsWith('2018')).length, 3);
});
