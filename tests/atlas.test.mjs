import test from 'node:test';
import assert from 'node:assert/strict';
import { atlasAreas, issueArea, matchesArea, mapCamera, overview, albumAreaPath, worldShapes } from '../src/lib/atlas.ts';
import { groupCollection, seriesKey } from '../src/lib/model.ts';

const series = (id, country, currency = 'Währung') => ({ id, country, currency, name: 'Serie A', key: seriesKey({ country, currency, name:'Serie A' }), expected: ['5', '10'] });
const note = (id, seriesId, originNote) => ({ id, seriesId, denomination: '5', originNote });

test('Exakte deutsche und englische Ländernamen sowie überprüfte Aliase teilen eine Kartenidentität', () => {
  for (const [expected, ...names] of [
    ['DE', 'Deutschland', 'Germany'], ['AT', 'Österreich', 'Austria'], ['HK', 'Hongkong', 'Hong Kong'],
    ['CI', 'Côte d’Ivoire', "Côte d'Ivoire", 'Elfenbeinküste'], ['US', 'USA', 'United States of America'],
    ['MD', 'Republik Moldau', 'Moldawien'], ['CD', 'DR Kongo'], ['CG', 'Republik Kongo'],
  ]) for (const name of names) assert.equal(issueArea(name).id, `iso:${expected}`, name);
  assert.notEqual(issueArea('Dominica').id, issueArea('Dominikanische Republik').id);
  assert.notEqual(issueArea('Niger').id, issueArea('Nigeria').id);
  assert.equal(issueArea('Scotland').id, 'region:GB-SCT');
  assert.equal(issueArea('Nordirland').code, undefined);
  assert.equal(issueArea('Northern Ireland').location.length, 2);
});

test('Kleine Gebiete haben einen eigenen Punkt und färben nicht das Nachbarland ein', () => {
  for (const [name, code] of [['Singapur', 'SG'], ['Hongkong', 'HK'], ['Macau', 'MO'], ['Färöer', 'FO'], ['Aruba','AW']]) {
    const area = issueArea(name);
    assert.equal(area.code, code);
    assert.equal(area.location.length, 2);
    assert.ok(!worldShapes.has(code));
  }
});

test('Währungsräume, Historisches und uneindeutige Freitextwerte bleiben getrennt', () => {
  for (const label of ['Euroraum', 'DDR', 'Deutsches Reich', 'Tschechoslowakei', 'Ostkaribische Währungsunion (ECCB)', 'Curaçao und Sint Maarten']) {
    assert.equal(issueArea(label).known, true, label);
    assert.equal(issueArea(label).location, undefined, label);
  }
  for (const label of ['Kongo', 'Korea', 'Nicht Thailand', 'Bei Wien gekauft', 'Weltweit']) {
    assert.equal(issueArea(label).known, false, label);
    assert.equal(issueArea(label).location, undefined, label);
  }
});

test('Nur Besitz zählt; Aliase zusammenfassen ohne Herkunftsnotiz und ohne leere Sollserien', () => {
  const groups = groupCollection([series('a', 'Japan'), series('b', 'Germany'), series('c', 'Deutschland'), series('d', 'Euroraum', 'Euro'), series('e', 'Italien')],
    [note('1','a','In Deutschland gekauft'), note('2','b'), note('3','c'), note('4','d')]);
  const areas = atlasAreas(groups);
  assert.equal(areas.length, 3);
  assert.equal(areas.reduce((n, row) => n + row.metrics.copies, 0), 4);
  const de = areas.find(area => area.id === 'iso:DE');
  assert.equal(de.metrics.copies, 2);
  assert.deepEqual(new Set(de.originals), new Set(['Germany', 'Deutschland']));
  assert.ok(matchesArea(de, 'Germany'));
  assert.ok(matchesArea(de, 'Deu'));
  assert.ok(!matchesArea(de, 'Euro'));
  assert.equal(areas.find(area => area.id === 'iso:JP').metrics.copies, 1);
  assert.ok(!areas.some(area => area.id === 'iso:IT'));
});

test('Kamera hält Zoom und Verschiebung innerhalb der Karte; Gebiet-Links sind sicher kodiert', () => {
  assert.deepEqual(mapCamera(-100, 10000, 1), overview);
  const view = mapCamera(0, 0, 42);
  assert.equal(view.zoom, 7);
  assert.ok(view.x > 0 && view.y > 0);
  const query = albumAreaPath('text:AT & CH?').split('?')[1];
  assert.equal(new URLSearchParams(query).get('gebiet'), 'text:AT & CH?');
});
