import { de } from './model.ts';
import type { Note, Series, Side } from './model.ts';
import { indexMotifs, searchMotifs, searchTopics } from './motif-search.ts';
import { depictions } from './motif-depiction-data.ts';
import type { MotifPerson } from './motif-depiction-data.ts';
import { indexMeanings, normalizedMotif, semanticThemes } from './motif-vocabulary.ts';
import type { SemanticIndex } from './motif-vocabulary.ts';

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
export type MotifText = { text: string; source?: { name: string; url: string }; evidence?: readonly MotifPerson[] };
export type MotifSide = MotifText & { side: Side; tags: ThemeId[]; meanings?: SemanticIndex };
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

export function motifTags(text: string, meanings = indexMeanings(text)): ThemeId[] {
  const tokens = motifKey(text).split(' ');
  const tags = (Object.keys(words) as (keyof typeof words)[]).filter(key => tokens.some(token => words[key].test(token)));
  const recognized = semanticThemes(meanings);
  const combined = [...new Set([...[...tags, ...searchTopics(text)].filter(tag => tag !== 'menschen'), ...recognized])];
  return combined.length ? combined : ['weitere'];
}

const personNames = new Map<string, MotifPerson[]>();
for (const series of depictions.values()) for (const sides of series.values()) for (const side of Object.values(sides)) {
  for (const person of side.people) for (const name of person.names) {
    if ((person.weight ?? 0) < 7) continue;
    const key = normalizedMotif(name);
    const list = personNames.get(key) ?? [];
    list.push(person);
    personNames.set(key, list);
  }
}
const contextName = /\b(?:hologramm?|wasserzeichen|watermark|signatur|signature|unterschrift|zitat|quote|gewidmet|gestaltet von|designed by|von ihm|von ihr|benannt nach|mikroschrift)\b/u;
function describesName(phrase: string, name: string) {
  if (phrase === name) return true;
  if (!phrase.startsWith(`${name} `)) return false;
  const rest = phrase.slice(name.length + 1);
  return /^(?:\d{4}(?: \d{4})?\b|vor\b|in uniform\b|mit (?:hut|brille|bart)\b|und\b)/u.test(rest);
}
function personalEvidence(text: string, onIssue: readonly MotifPerson[] = []): readonly MotifPerson[] {
  const normalized = normalizedMotif(text);
  if (contextName.test(normalized) || /\b(?:ohne|nicht|kein(?:e|er|en)?|without|not)\b/u.test(normalized)) return [];
  // Prefixes must indicate a depiction, not merely an association to the person.
  const forms = /\b(?:skulptur|statue|standbild|buste|bueste|kopf|bildnis|portrat|portraet|portrait)\b/u;
  const possible = normalized.replace(/^(?:(?:das |ein |eine )?(?:portrat|portraet|portrait|bildnis|kopf|figur|statue|skulptur|buste|bueste)(?: (?:von|der|des|of))? )/u, '');
  const catalogMatch = onIssue.filter(person => person.names.some(name => describesName(possible, normalizedMotif(name))));
  if (catalogMatch.length) return catalogMatch;
  // For a hand-entered photograph only recognize a verified full name if it is itself the motif.
  // Don't carry a portrait/statue classification from an unrelated banknote to the user's photo.
  const title = possible.replace(/(?: geboren)? \d{4}(?: \d{4})?$/u, '');
  const entries = personNames.get(title);
  if (!entries?.length) return [];
  const gender = ['frau','mann'].find(g => entries.every(person => person.words.includes(g)));
  if (!gender) return [];
  const words = [gender, 'person'];
  if (forms.test(normalized)) {
    if (/\b(?:skulptur|statue|standbild)\b/u.test(normalized)) words.push('skulptur');
    else if (/\b(?:buste|bueste)\b/u.test(normalized)) words.push('buste');
    else if (!/\bkopf\b/u.test(normalized)) words.push('portrat');
  }
  return [{ names: [title], words, weight: words.includes('portrat') ? 10 : 8 }];
}

export function makeExhibits(series: readonly Series[], notes: readonly Note[], lookup: MotifLookup): Exhibit[] {
  const byId = new Map(series.map(row => [row.id, row]));
  return notes.flatMap(note => {
    const row = byId.get(note.seriesId);
    if (!row) return [];
    const sides: MotifSide[] = [];
    for (const side of ['front', 'back'] as const) {
      const personal = (side === 'front' ? note.frontMotif : note.backMotif)?.trim();
      const catalog = lookup(row, note.denomination, side);
      const evidence = personal ? personalEvidence(personal, catalog?.evidence) : catalog?.evidence;
      const fact: MotifText | undefined = personal ? { text: personal, evidence } : catalog;
      if (fact?.text.trim()) {
        const meanings = indexMeanings(fact.text, evidence);
        sides.push({ ...fact, side, meanings, tags: motifTags(fact.text, meanings) });
      }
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
  return searchMotifs(indexMotifs(rows), theme, query).matches;
}
