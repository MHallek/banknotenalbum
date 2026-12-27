import test from 'node:test';
import assert from 'node:assert/strict';
import { filterMarketRows, marketRows, marketStatus } from '../src/lib/market.ts';
import { albumSlots, groupCollection, seriesKey } from '../src/lib/model.ts';
import { decodeBackup, encodeBackup } from '../src/lib/backup.ts';

const series = (id, name, expected, archive, overrides) => {
  const identity = { country: 'Euroraum', currency: 'Euro', name, ...overrides };
  return { id, ...identity, key: seriesKey(identity), expected, ...(archive && { archive }) };
};
const n = (id, seriesId, denomination) => ({ id, seriesId, denomination });
const original = { kind: 'catalog', catalogId: 'eur:first', coverage: 'entry', source: 'https://www.ecb.europa.eu/euro/banknotes/current/html/index.de.html', values: ['5','10','20','50','100','200','500'] };
const first = series('a','Serie 1 (2002)',['5','10'],{baseline:['5','10','500'],reference:original});
const second = series('b','Serie 2 (Europa-Serie)',['5','10','20']);
const copies = [n('a1','a','5'),n('a2','a','5'),n('a3','a','20'),n('b1','b','10'),n('b2','b','20')];
const rows = marketRows([first,second],copies, s => ({values:s.archive?.reference?.values ?? []}));
const miniBackup = (version = 2) => ({format:'banknotenalbum',version,series:[first,second],notes:copies,photos:[]});

test('Sammelziel und Referenz bleiben getrennt: entfernte Stückelung bleibt im Album und in der Referenz', () => {
  const a = groupCollection([first,second],copies)[0].currencies[0].series.find(s => s.series.id === 'a');
  assert.deepEqual([a.metrics.owned,a.metrics.total,a.metrics.copies],[1,2,3]);
  assert.ok(albumSlots(a).some(([value, have]) => value === '20' && have.length === 1));
  assert.ok(!albumSlots(a).some(([value]) => value === '500'));
  assert.ok(a.series.archive.reference.values.includes('500'));
});

test('Flohmarkt-Suche vergleicht Serien separat und zählt Exemplare korrekt', () => {
  assert.deepEqual(filterMarketRows(rows,'10 €').map(r=>[r.series.id,marketStatus(r.inGoal,r.copies,true)]),[['a','Wird gesucht'],['b','1 im Album']]);
  assert.deepEqual(filterMarketRows(rows,'Europa 20').map(r=>r.series.id),['b']);
  assert.deepEqual(filterMarketRows(rows,'500 EUR').map(r=>r.series.id),['a']);
  assert.deepEqual(filterMarketRows(rows,'500 Euro').map(r=>[r.series.id,marketStatus(r.inGoal,r.copies,true)]),[['a','Nicht im Sammelziel']]);
  assert.equal(filterMarketRows(rows,'5 Euro').find(r=>r.series.id==='a').copies,2);
  assert.equal(filterMarketRows(rows,'2002').length,0);
  assert.deepEqual(filterMarketRows(rows,'2002 10').map(r=>r.series.id),['a']);
});

test('Suchliste priorisiert angefangene Serien; bereits vorhandene und reine Referenzwerte sind nicht offen', () => {
  const third = series('c','Eigene Liste',['100']);
  const all = marketRows([third,second,first],copies,s=>({values:s.archive?.reference?.values ?? []}));
  assert.deepEqual(filterMarketRows(all,'').map(r=>[r.series.id,r.value]),[['a','10'],['b','5'],['c','100']]);
  assert.equal(marketStatus(false,0,false),'Kein Sammelziel');
});

test('Deutschland: exakte Suche mit DM, Tausendertrennzeichen und Dezimalwerten', () => {
  const dm = series('dm','Eigene Serie',['0.5','1000'],undefined,{country:'Deutschland',currency:'Deutsche Mark'});
  const german = marketRows([dm], []);
  assert.deepEqual(filterMarketRows(german,'1.000DM').map(r=>r.value),['1000']);
  assert.deepEqual(filterMarketRows(german,'0,50 DM').map(r=>r.value),['0.5']);
  assert.deepEqual(filterMarketRows(german,'100 DM').map(r=>r.value),[]);
});

test('Backup V2 behält Katalogreferenz, selbst erfasste Ausgabeliste und erstes Ziel unverändert', async () => {
  const input = miniBackup();
  input.series.push(series('m','Eigene Ausgabe',['5'],{baseline:['2','5'],reference:{kind:'manual',values:['2','5','100']}}));
  const state = await decodeBackup(input);
  const payload = JSON.parse(await (await encodeBackup(state)).text());
  assert.equal(payload.version,2);
  assert.deepEqual(await decodeBackup(payload),state);
  assert.deepEqual(payload.series[1].expected,['5','10','20']);
  assert.equal(payload.series[0].archive.reference.source,original.source);
  const older = miniBackup(1);
  older.series = older.series.map(({archive, ...s})=>s);
  assert.equal((await decodeBackup(older)).series[0].archive,undefined);
});

test('Backups lehnen beschädigte Referenzen ab, statt stillschweigend Nennwerte zu verlieren', async () => {
  for (const patch of [{source:'javascript:alert(1)'}, {coverage:'guess'}, {values:[]}, {values:['5','05']}, {values:[20]}, {catalogId:'x'}]) {
    const parsed = miniBackup();
    parsed.series[0] = {...first,archive:{reference:{...original,...patch}}};
    await assert.rejects(decodeBackup(parsed));
  }
});
