import assert from 'node:assert/strict';
import test from 'node:test';
import { encryptBackup, decryptBackup, encryptedFile } from '../src/lib/backup-crypto.ts';
import { inspectMerge, defaultSelection, buildMerge } from '../src/lib/backup-merge.ts';
import { inventoryCsv } from '../src/lib/inventory-export.ts';
import { appShellWorker } from '../src/lib/app-shell-sw.ts';

const series=(id,key,name='Name')=>({id,key,country:'Gebiet',currency:'Währung',name,expected:['10']});
const note=(id,seriesId,serial)=>({id,seriesId,denomination:'10',serial});

test('Import reuses existing series without replacing its target, copies conflicting IDs only when picked',()=>{
  const incoming={series:[{...series('donor','key'),expected:['20']}],notes:[note('old','donor','A'),note('other','donor','A'),note('new','donor','B')],photos:[{noteId:'old',front:new Blob(['a'])}]};
  const current={series:[series('mine','key')],notes:[note('old','mine','A')]};
  const groups=inspectMerge(incoming,current);
  assert.equal(groups[0].changed,true);
  assert.deepEqual(groups[0].notes.map(n=>n.conflict),['id','serial',undefined]);
  const selected=defaultSelection(groups);
  assert.deepEqual(buildMerge(incoming,current,groups,selected),{series:[],notes:[note('new','mine','B')],photos:[]});
  selected.notes.add('old');
  const copied=buildMerge(incoming,current,groups,selected,()=> 'copy');
  assert.equal(copied.photos[0].noteId,'copy');
  assert.equal(copied.notes[0].seriesId,'mine');
});
test('Import of a selected note automatically carries its new series and remaps colliding IDs',()=>{
  const incoming={series:[series('same','new-key')],notes:[note('a','same'),note('b','same')],photos:[]};
  const current={series:[series('same','old-key')],notes:[]};
  const result=buildMerge(incoming,current,inspectMerge(incoming,current),{series:new Set(),notes:new Set(['b'])},()=> 'renamed');
  assert.deepEqual(result.series,[series('renamed','new-key')]);
  assert.deepEqual(result.notes,[note('b','renamed')]);
});
test('CSV excludes trash, preserves zero-value and neutralises formulas',()=>{
  const csv=inventoryCsv([series('s','key',' =1+1')],[{...note('a','s','no serial'),eurCents:0},{...note('b','s'),denomination:'999',deletedAt:'y'}]);
  assert.match(csv,/^\uFEFF/);assert.ok(csv.includes(`"' =1+1"`));assert.ok(csv.includes('"0,00"'));
  assert.ok(!csv.includes('999'));assert.ok(!csv.includes('no serial'));
});
test('Authenticated encryption roundtrips; different files use fresh randomness; tampering and a wrong key fail',async()=>{
  const pass='eine wirklich lange Passphrase';
  const sample=new Blob(['{"album":"meins"}']);
  const one=await encryptBackup(sample,pass), two=await encryptBackup(sample,pass);
  assert.equal(await encryptedFile(one),true);assert.equal(await encryptedFile(sample),false);
  assert.notDeepEqual(new Uint8Array(await one.arrayBuffer()),new Uint8Array(await two.arrayBuffer()));
  assert.equal(await (await decryptBackup(one,pass,1024)).text(),await sample.text());
  await assert.rejects(decryptBackup(one,pass,8),/groß/);
  await assert.rejects(decryptBackup(one,pass+'x',1024),/falsche/);
  const bytes=new Uint8Array(await one.arrayBuffer());bytes[bytes.length-1]^=1;
  await assert.rejects(decryptBackup(new Blob([bytes]),pass,1024),/beschädigte/);
});
test('Worker S/W handles only same-origin precached files and never requests with Authorization',()=>{
  const events={};
  const base='https://example.invalid/album/';
  const self={registration:{scope:base},location:{origin:'https://example.invalid'},addEventListener:(key,f)=>{events[key]=f;}};
  new Function('self',appShellWorker(['assets/app-x.js'],'x'))(self);
  const testRequest=(url,method='GET',auth=false,mode='cors')=>{
    let reply=false;
    events.fetch({request:{url,method,mode,headers:{has:()=>auth}},respondWith: promise=>{reply=true;promise.catch(()=>{});}});
    return reply;
  };
  assert.equal(testRequest('https://db.invalid/auth/v1/user'),false);
  assert.equal(testRequest(base+'assets/app-x.js','POST'),false);
  assert.equal(testRequest(base+'assets/app-x.js','GET',true),false);
  assert.equal(testRequest(base+'unknown'),false);
  assert.equal(testRequest(base+'assets/app-x.js'),true);
});
