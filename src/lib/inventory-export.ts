import type { Note, Series } from './model.ts';
function quote(value: string|number|undefined) {
  const text=String(value ?? '');
  // Neutralise spreadsheet formulas, including after whitespace/control characters.
  const safe=typeof value==='string' && /^(?:[\s\u0000-\u001f]*[=+@-]|[\t\r\n])/.test(text) ? "'"+text : text;
  return '"'+safe.replaceAll('"','""')+'"';
}
function euro(value?:number) { return value===undefined ? undefined : (value/100).toFixed(2).replace('.',','); }
export function inventoryCsv(series:Series[],notes:Note[]) {
  const byId=new Map(series.map(s=>[s.id,s]));
  const heading=['Ausgabegebiet','Währung','Serie','Nennwert','Druckjahr','Zustand','Schätzwert EUR','Kaufpreis EUR','Tags','Favorit'];
  const rows: (string|number|undefined)[][]=[heading];
  for (const n of notes) {
    if (n.deletedAt) continue;
    const s=byId.get(n.seriesId); if (!s) continue;
    rows.push([s.country,s.currency,s.name,n.denomination.replace('.',','),n.year,n.grade ?? n.condition,euro(n.eurCents),euro(n.purchaseCents),(n.tags??[]).join('; '),n.favorite?'Ja':'Nein']);
  }
  return '\uFEFF'+rows.map(row=>row.map(quote).join(';')).join('\r\n')+'\r\n';
}
