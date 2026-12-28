import { de } from './model.ts';
import type { Note, Series, Side } from './model.ts';

export const themes = [
  { id: 'tiere', label: 'Tiere', color: '#f0ba80' },
  { id: 'natur', label: 'Natur', color: '#8ddac1' },
  { id: 'menschen', label: 'Persönlichkeiten & Menschen', color: '#eeafd0' },
  { id: 'architektur', label: 'Architektur', color: '#9cc5ff' },
  { id: 'technik', label: 'Technik', color: '#76dfea' },
  { id: 'unterwegs', label: 'Unterwegs', color: '#87dce8' },
  { id: 'kultur', label: 'Kultur', color: '#c6aff7' },
  { id: 'symbole', label: 'Symbole', color: '#eed88e' },
  { id: 'weitere', label: 'Weitere Motive', color: '#bac9e0' },
  { id: 'offen', label: 'Ohne Motivangabe', color: '#bac9e0' },
] as const;
export type ThemeId = typeof themes[number]['id'];
export const sideLabel = { front: 'Vorderseite', back: 'Rückseite' } as const;
export type MotifText = { text: string; source?: { name: string; url: string } };
export type MotifSide = MotifText & { side: Side; tags: ThemeId[] };
export type Exhibit = { note: Note; series: Series; sides: MotifSide[] };
export type MotifLookup = (series: Series, value: string, side: Side) => MotifText | undefined;
export type Match = Exhibit & { matches: MotifSide[] };

export function motifKey(value: string) {
  return value.toLowerCase().replace(/ß/g, 'ss')
    .normalize('NFD').replace(/\p{M}/gu, '').replace(/€/gu, ' euro ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
// Nur erkennbare Wörter; keine Bildanalyse und keine Ergänzungen zum Originaltext.
const words = {
  tiere: /^(?:tier(?:e|en|art|arten)?|animals?|birds?|elephants?|eagles?|adler|papagei(?:en)?|vogel|vogel(?:n|art|arten)|kolibri|kakadu|pelikan|kranich|eule|eulen|pinguin(?:e)?|elefant(?:en)?|tiger|lowe(?:n)?|leopard|jaguar|puma|pferd(?:e|en)?|hengst|zebra|bison|bar(?:en)?|pandabar|panda|kamel|kamele|krokodil|schmetterling(?:e)?|schildkrote(?:n)?|nashorn|kanguru|koala|hirsch|rentier|giraffe|wal(?:e|fisch)?|delfin(?:e)?|fisch(?:e)?|forelle|lachs|hai(?:e)?|wolf|wolfe|schwan|schwane|rind(?:er)?|kuh|kuhe|hahn|hund|katze|antilope|buffel|bartgeier|gemsbock)$/u,
  natur: /^(?:landschaft(?:en)?|nature|landscapes?|mountains?|rivers?|flowers?|natur|berg(?:e|en|kette|gipfel|landschaft)?|gebirge|alpen|fluss(?:e|landschaft)?|wasserfall(?:e)?|see(?:n)?|ozean|meer|welle(?:n)?|kuste|insel(?:n)?|wald|walder|regenwald|baum|baume|eiche|eichenblatt|kiefer|blume(?:n)?|blute(?:n)?|lotus|orchidee(?:n)?|pflanze(?:n)?|blatter|feld(?:er)?|wuste|vulkan|fels(?:en)?|gletscher|fruchte|ahornblatt|savanne|nationalpark)$/u,
  menschen: /^(?:portrat(?:s)?|portrait(?:s)?|people|queen|king|bildnis|buste|mensch(?:en)?|mann|frau(?:en)?|mutter|kind(?:er)?|konig(?:in)?|kaiser(?:in)?|prasident(?:in)?|person(?:en)?|arbeiter(?:in)?|bauer(?:in)?|tanzer(?:in)?|schriftsteller(?:in)?|komponist(?:in)?|dichter(?:in)?|wissenschaftler(?:in)?|schauspieler(?:in)?)$/u,
  architektur: /^(?:architektur(?:motiv)?|architecture|bridges?|buildings?|brucke(?:n)?|viadukt|gebaude|bauwerk(?:e)?|haus|hauser|palast|schloss|burg|tempel|kirche|dom|kathedrale|moschee|pagode|pyramide(?:n)?|turm|leuchtturm|tor|stadttor|gebaudeensemble|parlament|rathaus|synagoge|stadion|denkm[aä]l|obelisk|stadtsilhouette|stadtansicht|fenster|portal|fassade)$/u,
  technik: /^(?:technik|technology|mikroskop|microscope|teleskop|telescope|sextant|kompass|druckerpresse|dampfmaschine|maschine|maschinen|rechenmaschine|computer|radar|satellit(?:en)?|rakete|kraftwerk|glocke|astronomisch|elektrizitat)$/u,
  unterwegs: /^(?:ships?|boats?|railway|trains?|aircraft|schiff(?:e|en)?|segelboot|segelschiff|dampfschiff|schaufelraddampfer|boot(?:e)?|kanu|dschunke|fahre|floss|hafen|eisenbahn|zug|lokomotive|strassenbahn|flugzeug(?:e)?|doppeldecker|ballon|heissluftballon|auto|automobil|wagen|kutsche|fahrrad|rakete|raumschiff|kompass|navigation)$/u,
  kultur: /^(?:music|paintings?|sculpture|musik|notenblatt|partitur|instrument(?:e)?|klavier|geige|violine|cello|harfe|trommel(?:n)?|laute|tanz|ballett|theater|buhne|schauspiel|oper|literatur|buch|bucher|manuskript|gedicht|gemalde|holzschnitt|malerei|kunst(?:werk)?|skulptur|statue|relief|fresko|mosaik|textil|stickerei|teppich|keramik|druckerpresse)$/u,
  symbole: /^(?:flags?|symbols?|wappen|staatswappen|wappenschild|flagge|nationalflagge|siegel|emblem|symbol|ornament(?:e)?|rosette|rosetten|girlande|stern(?:e)?|sternbild|krone|fahne|adlerwappen|landkarte|weltkarte|europakarte|karte|geometrie|guilloche(?:n)?)$/u,
} satisfies Partial<Record<ThemeId, RegExp>>;

export function motifTags(text: string): ThemeId[] {
  const tokens = motifKey(text).split(' ');
  const tags = (Object.keys(words) as (keyof typeof words)[]).filter(key => tokens.some(token => words[key].test(token)));
  return tags.length ? tags : ['weitere'];
}

export function makeExhibits(series: readonly Series[], notes: readonly Note[], lookup: MotifLookup): Exhibit[] {
  const byId = new Map(series.map(row => [row.id, row]));
  return notes.flatMap(note => {
    const row = byId.get(note.seriesId);
    if (!row) return [];
    const sides: MotifSide[] = [];
    for (const side of ['front', 'back'] as const) {
      const personal = (side === 'front' ? note.frontMotif : note.backMotif)?.trim();
      const fact = personal ? { text: personal } : lookup(row, note.denomination, side);
      if (fact?.text.trim()) sides.push({ ...fact, side, tags: motifTags(fact.text) });
    }
    return [{ note, series: row, sides }];
  }).sort((a, b) => (b.note.year ?? 0) - (a.note.year ?? 0)
    || de.compare(a.series.country, b.series.country) || de.compare(a.note.id, b.note.id));
}

export function themeCounts(rows: readonly Exhibit[]) {
  const result = new Map<ThemeId, number>();
  for (const item of rows) {
    const tags = item.sides.length ? new Set(item.sides.flatMap(side => side.tags)) : ['offen'] as const;
    for (const tag of tags) result.set(tag, (result.get(tag) ?? 0) + 1);
  }
  return result;
}

export function filterExhibits(rows: readonly Exhibit[], theme: ThemeId | '', query = ''): Match[] {
  const terms = motifKey(query).split(' ').filter(Boolean);
  return rows.flatMap(item => {
    if (theme === 'offen' && item.sides.length) return [];
    const matches = item.sides.filter(side => !theme || side.tags.includes(theme));
    if (theme !== 'offen' && !matches.length) return [];
    const { note, series } = item;
    const identity = motifKey(`${series.country} ${series.currency} ${series.name} ${note.denomination} ${note.year ?? ''}`);
    const relevant = terms.filter(term => !identity.includes(term));
    const selected = relevant.length ? matches.filter(side => relevant.every(term => motifKey(side.text).includes(term))) : matches;
    return selected.length || (!matches.length && !relevant.length) ? [{ ...item, matches: selected }] : [];
  });
}
