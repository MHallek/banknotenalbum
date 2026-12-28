import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupCollection } from '../src/lib/model.ts';
import { buildPoster, sortPoster, makePosterTurnPlan, POSTER_TILE_MS, POSTER_TURN_MS } from '../src/lib/poster.ts';

const dm = { id:'s1', key:'dm', country:'Deutschland', currency:'DM', name:'BBK3', expected:['5','10','100','200'] };
const euro = { id:'s2', key:'e', country:'Euroraum', currency:'Euro', name:'Europa', expected:['5','10'] };
const notes = [
  { id:'one', seriesId:dm.id, denomination:'100', year:1993, eurCents:7000 },
  { id:'two', seriesId:dm.id, denomination:'5', year:1991, eurCents:0 },
  { id:'three', seriesId:dm.id, denomination:'10' },
  { id:'four', seriesId:euro.id, denomination:'5', year:2013, eurCents:1200 },
  { id:'five', seriesId:euro.id, denomination:'10' },
  { id:'trash', seriesId:euro.id, denomination:'5', deletedAt:'2026-12-28' },
];
const refs = [['one','front'],['one','back'],['two','back'],['two','back'],['three','front'],['four','front'],['trash','front'],['missing','back']]
  .map(([note_id, side]) => ({ note_id, side }));
const entries = buildPoster(groupCollection([dm,euro], notes), refs);
const ids = mode => sortPoster(entries, mode).map(entry => entry.note.id);

test('Bilderwand: nur vorhandene Exemplare mit Fotos, ohne Papierkorb oder Soll-Slots', () => {
  assert.deepEqual(entries.map(({ note, paired }) => [note.id, paired]), [['two',false],['three',false],['one',true],['four',false]]);
  assert.deepEqual(buildPoster(groupCollection([dm,euro], notes), []), []);
});
test('Bilderwand: stabile Sortierung, fehlende Jahre und Schätzwerte zuletzt, Null zählt', () => {
  assert.deepEqual(ids('country'), ['two','three','one','four']);
  assert.deepEqual(ids('denomination'), ['two','three','one','four']);
  assert.deepEqual(ids('year'), ['two','one','four','three']);
  assert.deepEqual(ids('value'), ['one','four','two','three']);
  assert.deepEqual(entries.map(entry => entry.note.id), ['two','three','one','four']);
});
test('Bilderwand: zufällige, einmalige Wendefolge mit insgesamt maximal 1,5 s', () => {
  const plan = makePosterTurnPlan(['a','b','c','a'], () => 0);
  assert.deepEqual([...plan.keys()], ['b','c','a']);
  assert.deepEqual([...plan.values()], [0,380,760]);
  assert.equal(Math.max(...plan.values()) + POSTER_TILE_MS, POSTER_TURN_MS);
  assert.deepEqual([...makePosterTurnPlan(['a'])], [['a',0]]);
  assert.deepEqual([...makePosterTurnPlan([])], []);
});
