import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analytics, distribution, emptyScope, nextGoals, nextScope, newNotePath, percent, selectedNotes, UNKNOWN } from '../src/lib/analytics.ts';
import { edgePair, toggleComparison } from '../src/lib/chronology.ts';
import { groupCollection, labelKey } from '../src/lib/model.ts';

function series(id, country, currency, name, expected) { return { id, country, currency, name, expected }; }
const sn = [series('de', 'Deutschland', 'DM', 'BBK 3', ['5','10','20']), series('jp', 'Japan', 'Yen', 'F', ['5']), series('hk', 'Hongkong', 'Dollar', 'Notizen', []), series('fr', 'Frankreich', 'Franc', 'Offenes Ziel', ['25'])];
const notes = [
  { id: 'a', seriesId: 'de', denomination: '5', year: 1989, condition: 0, eurCents: 0 },
  { id: 'b', seriesId: 'de', denomination: '5', year: 1990, condition: 10, eurCents: 1250 },
  { id: 'c', seriesId: 'de', denomination: '20', condition: 0 },
  { id: 'd', seriesId: 'de', denomination: '50', year: 1991 },
  { id: 'e', seriesId: 'jp', denomination: '5', year: 2024, eurCents: 10000 },
  { id: 'f', seriesId: 'hk', denomination: '12', year: 0 },
];
const groups = groupCollection(sn, notes);
const countryScope = { ...emptyScope, country: labelKey('Deutschland') };
const currencyScope = nextScope(countryScope, groups.find(group => group.key === countryScope.country).currencies[0].key);
const seriesScope = nextScope(currencyScope, 'de');

test('Kopien, verschiedene Nennwerte je Serie und Soll-Nennwerte werden getrennt gezählt', () => {
  const { metrics, distinct, complete, targets } = analytics(groups, emptyScope, {});
  assert.equal(metrics.copies, 6); assert.equal(distinct, 5);
  assert.equal(metrics.owned, 3); assert.equal(metrics.total, 5);
  assert.equal(complete, 1); assert.equal(targets, 3); assert.equal(percent(3, 5), 60);
  assert.equal(percent(0, 0), undefined); assert.equal(percent(249, 250), 99); assert.equal(percent(250, 250), 100);
});
test('Null EUR zählt als bekannte Bewertung, undefiniert nicht', () => {
  const onlyZero = analytics(groups, countryScope, { decade: 1980 });
  assert.equal(onlyZero.matched.valued, 1); assert.equal(onlyZero.matched.cents, 0n);
  const without = analytics(groups, countryScope, { decade: UNKNOWN });
  assert.equal(without.matched.valued, 0);
  assert.equal(analytics(groups, countryScope, {}).matched.cents, 1250n);
  assert.deepEqual(distribution(notes, 'value').map(bin => bin.count), [1,1,0,1,3]);
});
test('Exemplarfilter schneiden nicht das Soll und SKU-bezogene Mengen ab', () => {
  const view = analytics(groups, seriesScope, { decade: 1980, condition: 0 });
  assert.deepEqual(view.rows.map(r => [r.key, r.matched.copies, r.metrics.owned, r.metrics.total]), [['5',1,1,1],['10',0,0,1],['20',0,1,1],['50',0,0,0]]);
  assert.equal(view.metrics.owned, 2); assert.equal(view.metrics.total, 3);
  assert.equal(analytics(groups, seriesScope, { decade: 1980, condition: 10 }).matched.copies, 0);
});
test('Facetten werden UND-verknüpft; jedes Diagramm kann die eigene Facette ausnehmen', () => {
  const filter = { decade: 1990, value: 1, condition: 10 };
  assert.deepEqual(selectedNotes(notes, filter).map(note => note.id), ['b']);
  assert.deepEqual(selectedNotes(notes, { decade: 1990, condition: 0 }, 'decade').map(note => note.id), ['a','c']);
  assert.deepEqual(distribution(notes, 'decade').map(bin => [bin.key,bin.count]), [[1980,1],[1990,2],[2020,1],[UNKNOWN,2]]);
  assert.equal(distribution(notes,'condition').find(bin => bin.key === 0).count, 2);
  assert.equal(distribution(notes,'condition').find(bin => bin.key === UNKNOWN).count, 3);
});
test('Drilldown führt von Gebiet über Währung und Serie zu aufsteigend sortierten Nennwerten', () => {
  assert.equal(analytics(groups, emptyScope, {}).rows.length, 4);
  assert.deepEqual(analytics(groups, countryScope, {}).rows.map(row => row.label), ['DM']);
  assert.deepEqual(analytics(groups, currencyScope, {}).rows.map(row => row.label), ['BBK 3']);
  assert.deepEqual(analytics(groups, seriesScope, {}).rows.map(row => row.key), ['5','10','20','50']);
});
test('Schnellziele enthalten nur begonnene Serien, Exemplar-Links kodieren ihre Parameter', () => {
  const goals = nextGoals(analytics(groups, emptyScope, {}).groups);
  assert.deepEqual(goals.map(goal => [goal.group.series.id,goal.missing]), [['de',['10']]]);
  const url = new URL(newNotePath('a/?', '0.05'), 'https://example.test');
  assert.equal(url.pathname, '/neu'); assert.equal(url.searchParams.get('serie'), 'a/?'); assert.equal(url.searchParams.get('nennwert'), '0.05');
});
test('Komplett leeres Album und Serien ohne Ziel bleiben unterscheidbar', () => {
  const empty = analytics([], emptyScope, {});
  assert.equal(empty.rows.length, 0); assert.equal(empty.targets, 0);
  const noTarget = analytics(groups, { ...emptyScope, country: labelKey('Hongkong') }, {});
  assert.equal(noTarget.matched.copies, 1); assert.equal(noTarget.metrics.total, 0); assert.equal(noTarget.rows.length, 1);
});
test('Vergleich startet mit historischen Endpunkten; undatierte und einzelne Scheine bleiben wählbar', () => {
  assert.deepEqual(edgePair([...notes].reverse()), ['a','e']);
  assert.deepEqual(edgePair([notes[5],notes[2]]), ['f','c']);
  assert.deepEqual(edgePair([notes[2],notes[0]]), ['a','c']);
  assert.deepEqual(edgePair([notes[0]]), ['a','']);
  assert.deepEqual(edgePair([]), ['','']);
  assert.deepEqual(toggleComparison(['a','b'], 'd'), ['a','d']);
  assert.deepEqual(toggleComparison(['a','b'], 'a'), ['', 'b']);
  assert.deepEqual(toggleComparison(['','b'], 'a'), ['a','b']);
});
