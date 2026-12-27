import assert from 'node:assert/strict';
import test from 'node:test';
import catalog from '../src/data/banknote-catalog.json' with { type: 'json' };
import profiles from '../src/data/banknote-profiles.json' with { type: 'json' };

const fields = ['front', 'back', 'detail'];

test('Jedem Steckbrief ist genau ein Katalognennwert zugeordnet', () => {
  const catalogMap = new Map(catalog.map(row => [row.id, row.expected]));
  let count = 0;
  for (const [id, entries] of Object.entries(profiles.entries)) {
    assert.ok(catalogMap.has(id), id);
    for (const key of Object.keys(entries)) {
      assert.ok(catalogMap.get(id).includes(key), `${id} · ${key}`);
      count++;
    }
  }
  assert.ok(count >= 313);
});

test('Steckbriefe sind kurz und haben eine anklickbare https-Quelle', () => {
  for (const [id, entries] of Object.entries(profiles.entries)) {
    for (const [key, row] of Object.entries(entries)) {
      const label = `${id} · ${key}`;
      assert.ok(Object.keys(row).every(key => key === 'source' || fields.includes(key)), label);
      const source = profiles.sources[row.source];
      assert.ok(source?.name, label);
      const url = new URL(source.url);
      assert.equal(url.protocol, 'https:', label);
      assert.equal(url.username + url.password, '', label);
      const words = fields.flatMap(field => (row[field] ?? '').trim().split(/\s+/u).filter(Boolean));
      assert.ok(words.length > 0 && words.length <= 300, label);
    }
  }
});

test('Ausgaben werden getrennt geführt, fehlende Texte nicht erfunden', () => {
  const bySeries = profiles.entries;
  assert.match(bySeries['jp:f']['1000'].back, /Hokusai/);
  assert.doesNotMatch(bySeries['jp:e']['1000'].back, /Hokusai/);
  assert.equal(bySeries['jp:f']['2000'], undefined);
  assert.equal(bySeries['eur:europa']['500'], undefined);
  assert.equal(bySeries['jp:c'], undefined);
  assert.match(bySeries['gb:g-king']['10'].front, /Charles/);
  assert.match(bySeries['gb:g-queen']['10'].front, /Elisabeth/);
});
