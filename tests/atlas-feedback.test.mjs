import test from 'node:test';
import assert from 'node:assert/strict';
import { atlasAreas, atlasMapArea, issueArea, matchesArea } from '../src/lib/atlas.ts';
import { atlasPreview } from '../src/lib/atlas-preview.ts';
import { groupCollection } from '../src/lib/model.ts';
import tiles from '../src/data/country-flags.json' with { type: 'json' };

test('Deutsch ist ein exakter Atlas-Alias für Deutschland; historische und gemeinsame Gebiete bleiben separat', () => {
  for (const input of ['Deutsch', ' DEUTSCH ', 'Deutschland', 'Germany']) assert.equal(issueArea(input).id, 'iso:DE');
  for (const input of ['Deutsches Reich', 'DDR', 'Euroraum', 'Deutsch Nord']) {
    assert.notEqual(issueArea(input).id, 'iso:DE');
    assert.equal(issueArea(input).location, undefined);
  }
  assert.ok(issueArea('Deutsch').location);
});

test('Einträge mit Deutsch und Deutschland addieren sich ohne Änderungen am gespeicherten Ausgabegebiet', () => {
  const series = ['Deutsch','Deutschland','DDR','Euroraum'].map((country, i) => ({ id: String(i), key: country, country, currency: 'Mark', name: String(i), expected: ['5'] }));
  const notes = series.map(row => ({ id: `n${row.id}`, seriesId: row.id, denomination: '5' }));
  const areas = atlasAreas(groupCollection(series, notes));
  const germany = areas.find(area => area.id === 'iso:DE');
  assert.equal(germany.metrics.copies, 2);
  assert.equal(germany.series.length, 2);
  assert.ok(matchesArea(germany, 'Deutsch'));
  assert.equal(areas.find(area => area.label === 'DDR').metrics.copies, 1);
  assert.equal(series[0].country, 'Deutsch');
});

test('Atlas-Vorschau verwendet ein belegtes Ausgabebeispiel oder klar gekennzeichnete Katalogdaten', () => {
  const germany = atlasPreview('iso:DE');
  assert.ok(germany.example);
  assert.ok(!germany.example.includes('EUR'));
  assert.match(germany.source.url, /^https:\/\//);
  assert.match(atlasPreview('text:euroraum').example, /EUR/);
  assert.equal(atlasPreview('text:ein neues gebiet').detail, 'Noch keine Banknoteninfos im Weltkatalog.');
  assert.equal(atlasMapArea('AU').metrics.copies, 0);
  assert.equal(atlasMapArea('_SL'), undefined);
});

test('Statische Flaggen decken wichtige Gebiete ab und sind eindeutig', () => {
  for (const code of ['DE','FR','US','TH','JP','EU','GB-SCT']) assert.ok(tiles.codes.includes(code));
  assert.equal(new Set(tiles.codes).size, tiles.codes.length);
  assert.ok(tiles.codes.length <= tiles.columns * tiles.rows);
});
