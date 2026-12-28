export type Issue = { entryId: string; value: string; from: string; lastLegalYear?: number; note?: string };
const firstEuro = ['5','10','20','50','100','200','500'].map(value => ({ entryId:'eur:first', value, from:'2002' }));
const europa = [ ['5','2013-05-02'], ['10','2014-09-23'], ['20','2015-11-25'], ['50','2017-04-04'], ['100','2019-05-28'], ['200','2019-05-28'] ].map(([value,from]) => ({ entryId:'eur:europa', value, from }));
const dm = [ ['5','1992-10-27'], ['10','1991-04-16'], ['20','1992-03-30'], ['50','1991-09-30'], ['100','1990-10-01'], ['200','1990-10-01'], ['500','1992-10-27'], ['1000','1992-10-27'] ].map(([value,from]) => ({ entryId:'de:bbk3', value, from, lastLegalYear:2001 }));
export const issuePeriods: Issue[] = [...firstEuro, ...europa, ...dm].map(issue => issue.entryId === 'eur:first' && issue.value === '500'
  ? { ...issue, note:'Seit April 2019 nicht mehr ausgegeben; weiterhin gesetzliches Zahlungsmittel.' } : issue);
export function issuesInYear(rows: readonly Issue[], year: number, onlyNew: boolean) {
  return rows.filter(row => { const start = Number(row.from.slice(0,4)); return onlyNew ? start === year : start <= year && (row.lastLegalYear === undefined || row.lastLegalYear >= year); });
}
