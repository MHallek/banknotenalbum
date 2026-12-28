import type { Note, Series, Snapshot } from './model.ts';
import { NO_SERIES_ID_PREFIX } from './series-assignment.ts';

type Current = Pick<Snapshot,'series'|'notes'>;
export type MergeSeries = { source: Series; existing?: Series; collision: boolean; changed: boolean; notes: MergeNote[] };
export type MergeNote = { source: Note; conflict?: 'id'|'serial'; existing?: Note };
export type MergeSelection = { series: Set<string>; notes: Set<string> };
function serialKey(seriesKey:string,note:Note) {
  const serial=note.serial?.trim().toLocaleUpperCase('de');
  return serial ? JSON.stringify([seriesKey,note.denomination,serial]) : '';
}
export function inspectMerge(incoming: Snapshot, current: Current): MergeSeries[] {
  const ids=new Map(current.series.map(s=>[s.id,s]));
  const keys=new Map(current.series.map(s=>[s.key,s]));
  const notes=new Map(current.notes.map(n=>[n.id,n]));
  const serials=new Map<string,Note>();
  for (const note of current.notes) {
    const series=ids.get(note.seriesId); if (!series) continue;
    const key=serialKey(series.key,note); if (key) serials.set(key,note);
  }
  const groups=incoming.series.map(source=>{
    const existing=keys.get(source.key);
    return {source,existing,collision:ids.has(source.id)&&existing?.id!==source.id,
      changed:!!existing && JSON.stringify([source.expected,source.archive])!==JSON.stringify([existing.expected,existing.archive]),
      notes:[] as MergeNote[]};
  });
  const byId=new Map(groups.map(row=>[row.source.id,row]));
  for (const note of incoming.notes) {
    const row=byId.get(note.seriesId); if (!row) continue;
    const prior=notes.get(note.id);
    const maybe=serials.get(serialKey(row.source.key,note));
    const match: MergeNote = prior ? {source:note,conflict:'id',existing:prior}
      : maybe ? {source:note,conflict:'serial',existing:maybe} : {source:note};
    row.notes.push(match);
  }
  return groups;
}
export function defaultSelection(groups: MergeSeries[]): MergeSelection {
  return {
    series:new Set(groups.filter(g=>!g.existing).map(g=>g.source.id)),
    notes:new Set(groups.flatMap(g=>g.notes.filter(n=>!n.conflict).map(n=>n.source.id))),
  };
}
export function buildMerge(snapshot: Snapshot, current: Current, groups: MergeSeries[], selection: MergeSelection, random=()=>crypto.randomUUID()): Snapshot {
  const ids=new Set([...snapshot.series,...current.series].map(s=>s.id));
  const noteIds=new Set([...snapshot.notes,...current.notes].map(n=>n.id));
  const mapping=new Map<string,string>();
  function make(used:Set<string>,prefix='') {
    let id: string;
    do { id=prefix+random(); } while (used.has(id));
    used.add(id);return id;
  }
  const result: Snapshot={series:[],notes:[],photos:[]};
  for (const row of groups) {
    const selected=row.notes.filter(n=>selection.notes.has(n.source.id));
    if (!selection.series.has(row.source.id)&&!selected.length) continue;
    let id=row.existing?.id ?? row.source.id;
    if (!row.existing) {
      if (row.collision) id=make(ids,row.source.id.startsWith(NO_SERIES_ID_PREFIX)?NO_SERIES_ID_PREFIX:'');
      result.series.push({...row.source,id});
    }
    for (const note of selected) {
      const noteId=note.conflict==='id'?make(noteIds):note.source.id;
      mapping.set(note.source.id,noteId);
      result.notes.push({...note.source,id:noteId,seriesId:id});
    }
  }
  for (const photo of snapshot.photos) {
    const id=mapping.get(photo.noteId); if (id) result.photos.push({...photo,noteId:id});
  }
  return result;
}
