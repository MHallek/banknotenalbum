import assert from 'node:assert/strict';
import test from 'node:test';
import catalog from '../src/data/banknote-catalog.json' with { type: 'json' };
import profiles from '../src/data/banknote-profiles.json' with { type: 'json' };

const fields = ['front', 'back', 'detail', 'issued', 'color', 'material'];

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
  assert.ok(count >= 447);
});

test('Steckbriefe sind kurz und haben eine anklickbare https-Quelle', () => {
  for (const [id, entries] of Object.entries(profiles.entries)) {
    for (const [key, row] of Object.entries(entries)) {
      const label = `${id} · ${key}`;
      assert.ok(Object.keys(row).every(key => key === 'source' || key === 'more' || fields.includes(key)), label);
      const ids = [row.source, ...(row.more ?? [])];
      assert.equal(ids.length, new Set(ids).size, label);
      for (const id of ids) {
        const source = profiles.sources[id];
        assert.ok(source?.name, label);
        const url = new URL(source.url);
        assert.equal(url.protocol, 'https:', label);
        assert.equal(url.username + url.password, '', label);
      }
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
  assert.match(bySeries['jp:c']['1000'].front, /Hirobumi/);
  assert.notEqual(bySeries['jp:c']['500'].issued, bySeries['jp:b']['500'].issued);
  assert.equal(bySeries['sg:4']['2'].material, 'Papier');
  assert.equal(bySeries['sg:4-polymer']['2'].material, 'Polymer');
  assert.equal(bySeries['ph:fpp']['20'], undefined);
  assert.equal(bySeries['qa:5']['1'].front, undefined);
  assert.equal(bySeries['ae:3']['20'], undefined);
  assert.match(bySeries['gb:g-king']['10'].front, /Charles/);
  assert.match(bySeries['gb:g-queen']['10'].front, /Elisabeth/);
});

test('Alle 13 Euro-Steckbriefe enthalten Ausgabedatum, Motive und auf die Serie passende Quellen', () => {
  for (const id of ['eur:first', 'eur:europa']) {
    const row = catalog.find(entry => entry.id === id);
    const notes = profiles.entries[id];
    assert.equal(Object.keys(notes).length, row.expected.length);
    for (const amount of row.expected) {
      const profile = notes[amount];
      assert.match(profile.issued, /^\d{2}\.\d{2}\.\d{4}$/);
      assert.ok(profile.front && profile.back && profile.color);
      assert.ok(profile.detail.split(/\s+/u).length >= 50);
      assert.match(profiles.sources[profile.source].url, id === 'eur:first' ? /erste-serie/ : /europa-serie/);
    }
  }
  assert.equal(profiles.entries['eur:europa']['20'].issued, '25.11.2015');
  assert.match(profiles.entries['eur:europa']['20'].detail, /Porträtfenster/);
  assert.equal(profiles.entries['eur:europa']['500'], undefined);
});
