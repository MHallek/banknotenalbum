import test from 'node:test';
import assert from 'node:assert/strict';
import { makeExhibits, filterExhibits, motifTags, themeCounts } from '../src/lib/motifs.ts';
import { catalogMotif } from '../src/lib/catalogMotifs.ts';

const row = { id:'a', key:'x', country:'Euroraum', currency:'Euro', name:'Serie 2 (Europa-Serie)', expected:['5'] };
const note = (id, data={}) => ({id, seriesId:'a', denomination:'20', ...data});
const blank = () => undefined;

test('Themen verwenden erkennbare Wörter und erlauben mehrere Motive pro Seite', () => {
  assert.deepEqual(motifTags('Adler über dem Fluß'), ['tiere','natur']);
  assert.deepEqual(motifTags('Segelschiff und BRÜCKE'), ['architektur','unterwegs']);
  assert.deepEqual(motifTags('Bridge and birds'), ['tiere','architektur']);
  assert.deepEqual(motifTags('Tierarztpraxis'), ['weitere']);
});
test('Ein Exemplar zählt je Thema nur einmal; mehrere Exemplare zählen einzeln', () => {
  const items = makeExhibits([row],[note('1',{frontMotif:'Brücke',backMotif:'Brücke am Fluss'}),note('2',{backMotif:'Brücke'})],blank);
  assert.equal(themeCounts(items).get('architektur'),2);
  assert.equal(themeCounts(items).get('natur'),1);
  const results = filterExhibits(items,'natur');
  assert.deepEqual(results.map(x=>x.matches.map(y=>y.side)),[['back']]);
});
test('Suche grenzt passende Seiten ein und lässt die Originaltexte unverändert', () => {
  const items = makeExhibits([row],[note('1',{frontMotif:'Schiff',backMotif:'BRÜCKE am Fluss',year:2020})],blank);
  const results = filterExhibits(items,'','20 € brucke');
  assert.equal(results[0].matches[0].text,'BRÜCKE am Fluss');
  assert.deepEqual(results[0].matches.map(x=>x.side),['back']);
  assert.equal(filterExhibits(items,'unterwegs','Fluss').length,0);
});
test('Katalog verwechselt weder Ausgaben noch Nennwerte und hängt nicht am persönlichen Soll', () => {
  const earlier = {...row,name:'Serie 1 (2002)'};
  const back = catalogMotif(row,'20','back');
  assert.match(back.text,/Malta/);
  assert.match(back.source.url,/^https:\/\//);
  assert.notEqual(catalogMotif(earlier,'20','back')?.text,back.text);
  assert.equal(catalogMotif(row,'500','back'),undefined);
  assert.equal(catalogMotif({...row,name:'Unbekannt'},'20','back'),undefined);
  assert.equal(catalogMotif({...row,archive:{reference:{kind:'manual',values:['20']}}},'20','back'),undefined);
});
test('Eigene Motive stehen vor Katalogangaben; die andere Seite behält ihre genaue Quelle', () => {
  const items = makeExhibits([row],[note('1',{frontMotif:'Eigene Beschreibung'})],catalogMotif);
  assert.equal(items[0].sides[0].text,'Eigene Beschreibung');
  assert.equal(items[0].sides[0].source,undefined);
  assert.ok(items[0].sides[1].source);
});
test('Unbekannte Beschreibungen und fehlende Angaben sind verschiedene Gruppen', () => {
  const items = makeExhibits([row],[note('1',{frontMotif:'Muster X'}),note('2',{frontMotif:' ',frontNote:'Schiff, nur Notiz'}),note('3',{seriesId:'unbekannt'})],blank);
  assert.equal(items.length,2);
  assert.deepEqual(filterExhibits(items,'offen').map(x=>x.note.id),['2']);
  assert.deepEqual(filterExhibits(items,'weitere').map(x=>x.note.id),['1']);
});
