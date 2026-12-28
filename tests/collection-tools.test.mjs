import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyFilters, filterNotes, filterError, summarizeCosts, tagsInput, validFilters } from '../src/lib/collection-tools.ts';
import { issuePeriods, issuesInYear } from '../src/lib/issue-periods.ts';
import { formatEur, groupCollection } from '../src/lib/model.ts';
import { distribution, UNC_BUCKET, selectedNotes } from '../src/lib/analytics.ts';
import { encodeBackup, readBackupFile } from '../src/lib/backup.ts';
const a={ id:'a', key:'["euroraum","euro","serie 1"]', country:'Euroraum',currency:'Euro',name:'Serie 1',expected:['5','10','20','50'] };
const b={ ...a, id:'unassigned_b',name:'Ohne Serie',expected:[] };
const notes=[
  {id:'1',seriesId:'a',denomination:'20',year:1995,tags:['Urlaub','Tausch'],grade:'UNC',condition:0,originNote:'Flohmarkt Wien',backMotif:'Brücke',eurCents:6001,purchaseCents:7000,favorite:true},
  {id:'2',seriesId:'a',denomination:'20',year:2002,condition:0,eurCents:5000},
  {id:'3',seriesId:'unassigned_b',denomination:'5',condition:3,purchaseCents:0},
  {id:'4',seriesId:'a',denomination:'50',eurCents:123,purchaseCents:50,deletedAt:'2026-12-28T06:00:00.000Z'},
];
const refs=[{note_id:'1',side:'front'},{note_id:'2',side:'front'},{note_id:'2',side:'back'}];
const filter = f => filterNotes(notes,[a,b],refs,{ ...emptyFilters,...f }).map(n => n.id);
test('kombinierte Filter: Tags, Herkunft, Motiv, Jahr, Wert, Serie, Währung und Foto',()=>{
  assert.deepEqual(filter({tags:'urlaub; tausch',from:'1990',to:'1999',min:'60,01',origin:'Wien',motif:'Brücke',photo:'back',series:'a',currency:'Euro',favorite:true}),['1']);
  assert.deepEqual(filter({min:'50,01'}),['1']);
  assert.deepEqual(filter({photo:'none'}),['3']);
  assert.deepEqual(filter({photo:'front'}),['3']);
  assert.deepEqual(filter({photo:'back'}),['1','3']);
});
test('Dubletten zählen unabhängig von anderen Filtern, aber ohne Papierkorb und ohne Serienablage',()=>{
  assert.deepEqual(filter({duplicate:true, from:'2000'}),['2']);
  assert.deepEqual(filter({unassigned:true}),['3']);
  assert.deepEqual(filter({query:'50'}),[]);
});
test('UNC bleibt von der numerischen Null unterscheidbar',()=>{
  assert.deepEqual(filter({condition:'UNC'}),['1']);
  assert.deepEqual(filter({condition:'0'}),['2']);
  assert.equal(distribution(notes,'condition').find(b=>b.key===UNC_BUCKET).count,1);
  assert.deepEqual(selectedNotes(notes,{condition:UNC_BUCKET}).map(x=>x.id),['1']);
});
test('Ansicht und Eingabe werden begrenzt, ungültige Spannen liefern keine Ergebnisse',()=>{
  assert.deepEqual(tagsInput('  Urlaub ; urlaub; Tausch '),['Urlaub','Tausch']);
  assert.deepEqual(validFilters({query:'Wien',unassigned:true,duplicate:'true',unused:1}),{...emptyFilters,query:'Wien',unassigned:true});
  assert.ok(filterError({...emptyFilters,from:'2002',to:'1995'}));
  assert.ok(filterError({...emptyFilters,min:'2,024'}));
  assert.deepEqual(filter({min:'9',max:'8'}),[]);
});
test('Kostenvergleich nur für dieselben Scheine; fehlend ist nicht null Euro',()=>{
  assert.deepEqual(summarizeCosts(notes), { comparable:1,bought:2,valued:2,cost:7000n,value:11001n,matchedCost:7000n,matchedValue:6001n,difference:-999n });
  assert.equal(formatEur(-999n),'−9,99 €');
  assert.equal(formatEur(-2n),'−0,02 €');
});
test('Zeitachse trennt Gültigkeit und Erstausgabe und kennt den 500er nur in der ersten Serie',()=>{
  assert.equal(issuesInYear(issuePeriods,1995,false).length,8);
  assert.equal(issuesInYear(issuePeriods,1995,true).length,0);
  assert.equal(issuesInYear(issuePeriods,2002,true).length,7);
  assert.equal(issuesInYear(issuePeriods,2019,true).length,2);
  assert.equal(issuesInYear(issuePeriods,2019,false).filter(x=>x.value==='500').length,1);
});
test('Papierkorb und neue Angaben im Backup V3, Fortschritt zählt je Nennwert',async()=>{
  const dated=notes[3];
  const backup=await encodeBackup({ series:[a,b],notes,photos:[] });
  const read=await readBackupFile(new File([backup],'album.json'));
  assert.deepEqual(read.notes[0].tags,['Urlaub','Tausch']);
  assert.equal(read.notes[0].grade,'UNC');
  assert.equal(read.notes[0].purchaseCents,7000);
  assert.equal(read.notes[3].deletedAt,dated.deletedAt);
  const grouped=groupCollection([a],notes.filter(n=>!n.deletedAt));
  assert.equal(grouped[0].metrics.owned,1);
  assert.equal(grouped[0].metrics.total,4);
});
