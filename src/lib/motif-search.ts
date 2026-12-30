import type { Side } from './model.ts';
import { issueArea } from './atlas.ts';
import { expandQueryName, indexMeanings, isPersonMeaning, motifConcept, nearbyMeaning, semanticAliases, themeForConcept } from './motif-vocabulary.ts';
import type { SemanticIndex } from './motif-vocabulary.ts';
import type { Exhibit, Match, MotifSide, ThemeId } from './motifs.ts';

const normalize = (text: string) => text.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '');
const tokenize = (text: string): string[] => normalize(text)
  .replace(/\b(stein|bogen|hange|stahl|holz|eisenbahn|kanal)[\s\u2010-\u2014-]+(br(?:u|ue)cke[n]?)\b/gu, '$1$2')
  .match(/[\p{L}\p{N}]+/gu) ?? [];
const wordKey = (text: string) => tokenize(text).join(' ');
const german = (word: string) => word.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');

// Controlled vocabulary: rules connect words, never infer details from a photo or a country.
const equivalents = [
  'portrat portrats portraet bildnis bildnisse portrait portraits abbild',
  'buste busten bust busts', 'brucke brucken bruecke bruecken bridge bridges',
  'gebaude gebaeude bauwerk bauwerke building buildings', 'tempel temple temples',
  'kirche kirchen church churches', 'kathedrale kathedralen cathedral cathedrals',
  'palast palaste palace palaces', 'leuchtturm leuchtturme lighthouse lighthouses',
  'vogel vogeln voegel bird birds', 'adler eagle eagles', 'papagei papageien parrot parrots',
  'kolibri kolibris hummingbird hummingbirds', 'eule eulen owl owls', 'falke falken falcon falcons',
  'elefant elefanten elephant elephants', 'tiger tigers', 'jaguar jaguare jaguars',
  'lowe lowen loewe lion lions', 'bar baren baer bear bears', 'pferd pferde pferden horse horses',
  'fisch fische fischen fish fishes', 'schildkrote schildkroten turtle turtles',
  'schmetterling schmetterlinge butterfly butterflies', 'wal wale walen whale whales',
  'berg berge bergen mountain mountains', 'gebirge bergkette bergketten mountainrange',
  'fluss flusse flussen flusslauf flusslaufe river rivers', 'wasserfall wasserfalle waterfall waterfalls',
  'landschaft landschaften landscape landscapes', 'meer meere sea seas', 'welle wellen wave waves',
  'insel inseln island islands', 'wald walder forest forests', 'regenwald regenwalder rainforest rainforests',
  'baum baume baumen tree trees', 'blume blumen flower flowers', 'blute bluten blossom blossoms',
  'orchidee orchideen orchid orchids', 'vulkan vulkane volcano volcanoes',
  'schiff schiffe schiffen ship ships', 'boot boote booten boat boats',
  'segelboot segelboote segelschiff segelschiffe sailboat sailboats segler',
  'zug zuge train trains', 'eisenbahn railway railways', 'lokomotive lokomotiven lok locomotive locomotives',
  'flugzeug flugzeuge flieger airplane airplanes aircraft plane planes',
  'auto autos automobil automobile car cars', 'satellit satelliten satellite satellites',
  'mikroskop mikroskope microscope microscopes', 'fernrohr fernrohre teleskop teleskope telescope telescopes',
  'gemalde gemaelde painting paintings', 'statue statuen statue statues', 'skulptur skulpturen sculpture sculptures',
  'klavier klaviere piano pianos', 'geige geigen violine violinen violin violins',
  'wappen staatswappen wappenschild heraldik', 'fahne fahnen flagge flaggen nationalflagge flag flags',
  'landkarte landkarten map maps', 'krone kronen crown crowns', 'stern sterne sternen star stars',
  'konigin koenigin queen', 'konig koenig king kings', 'kaiser emperor',
] as const;
const aliases = new Map<string, string>();
for (const family of equivalents) for (const word of family.split(' ')) aliases.set(german(word), family.split(' ')[0]);

// A broader query may match a named subtype, not the reverse. Use word boundaries or reviewed compounds.
const narrow: Record<string, RegExp> = {
  vogel: /^(?:adler|papagei|kolibri|eule|falke|geier|bussard|schwan|gans|ganse|ente|kakadu|spatz|taube|pelikan|kranich|storch|pinguin|paradiesvogel|eisvogel|quetzal|tukan|emu|strauss|kiwi|eagle|parrot|owl|falcon|toucan|hummingbird|macaw|penguin|crane|parakeet)(?:e|en|n|s)?$/u,
  brucke: /^(?:stein|bogen|hange|stahl|holz|eisenbahn|seil|fluss|kanal|beton|fus[s]?ganger|stra[s]sen|klapp|zug|kabel|schragseil)brucke(?:n)?$|^(?:viadukt|viaduct)(?:e|s)?$/u,
  berg: /^(?:berg(?:gipfel|kette|landschaft|massiv|zug)|gebirge|alpen|hochgebirge|vulkan|vulkane|mountainrange)$/u,
  fluss: /^(?:strom|flusslandschaft|flussdelta|flussmundung|flusslauf|wasserlauf)$/u,
  baum: /^(?:ahorn|eiche|buche|fichte|tanne|kiefer|palme|pinie|birke|zeder|baobab|affenbrotbaum|regenwaldbaum)(?:n|en)?$/u,
  blume: /^(?:rose|tulpe|orchidee|lotus|se(e)?rose|edelweiss|nelke|mohn|iris|lilie|sonnenblume|hibiskus|magnolie)(?:n)?$/u,
  schiff: /^(?:segel|dampf|fracht|kriegs|fischer|forschungs|passagier|container|schaufelrad|kreuzfahrt)schiff(?:e)?$|^(?:fahre|fregatte|korvette|karavelle|jacht|yacht|dschunke|steamship)(?:n|s)?$/u,
  boot: /^(?:segel|motor|fischer|ruder|rettungs|tret|u)boot(?:e)?$|^(?:kanu|kajak|flo[s]s)(?:e|s)?$/u,
};
const topicAliases: Record<string, ThemeId> = {
  tier:'tiere', tiere:'tiere', tierwelt:'tiere', animal:'tiere', animals:'tiere', fauna:'tiere',
  natur:'natur', nature:'natur', landschaften:'natur', naturmotive:'natur',
  menschen:'menschen', personlichkeiten:'menschen', 
  architektur:'architektur', architecture:'architektur', bauwerke:'architektur',
  technik:'technik', technology:'technik', wissenschaft:'technik',
  verkehr:'unterwegs', transport:'unterwegs', unterwegs:'unterwegs', verkehrsmittel:'unterwegs',
  kultur:'kultur', culture:'kultur', symbole:'symbole', symbols:'symbole',
};
const keywordThemes: readonly [ThemeId, RegExp][] = [
  ['tiere', /^(?:vogel|adler|papagei|kolibri|eule|falke|elefant|tiger|jaguar|lowe|bar|pferd|fisch|schildkrote|schmetterling|wal)$/u],
  ['natur', /^(?:berg|gebirge|fluss|wasserfall|landschaft|meer|welle|insel|wald|regenwald|baum|blume|blute|orchidee|vulkan)$/u],
  ['menschen', /^(?:portrat|buste|konigin|konig|kaiser)$/u],
  ['architektur', /^(?:brucke|gebaude|tempel|kirche|kathedrale|palast|leuchtturm)$/u],
  ['technik', /^(?:satellit|mikroskop|fernrohr)$/u],
  ['unterwegs', /^(?:schiff|boot|segelboot|zug|eisenbahn|lokomotive|flugzeug|auto)$/u],
  ['kultur', /^(?:gemalde|statue|skulptur|klavier|geige)$/u],
  ['symbole', /^(?:wappen|fahne|landkarte|krone|stern)$/u],
];
const topicOf = (word: string): ThemeId | undefined => Object.hasOwn(topicAliases, word) ? topicAliases[word] : undefined;
const subtype = (family: string, word: string) => Object.hasOwn(narrow, family) && narrow[family].test(word);
export function searchTopics(text: string) {
  const words = tokenize(expandQueryName(normalize(text)));
  const concepts = words.flatMap(word => { const concept = motifConcept(word); return concept ? themeForConcept(concept) : []; });
  const legacy = keywordThemes.filter(([, pattern]) => words.some(word => {
    const key = aliases.get(german(word)) ?? word;
    if (pattern.test(key)) return true;
    return Object.keys(narrow).some(family => pattern.test(family) && subtype(family, word));
  })).map(([theme]) => theme);
  return [...new Set([...concepts, ...legacy])];
}
const areaFamilies = [
  'deutschland|deutsch|deutsche|deutschen|deutscher|germany',
  'vereinigtes konigreich|grossbritannien|united kingdom|uk|britisch|britische|britischen|britischer',
  'usa|vereinigte staaten|vereinigte staaten von amerika|united states|united states of america|us|amerikanisch|amerikanische|amerikanischen',
  'osterreich|oesterreich|austria|osterreichisch|osterreichische|osterreichischen',
  'schweiz|switzerland|schweizerisch|schweizerische|schweizer',
  'brasilien|brasil|brazil|brasilianisch|brasilianische|brasilianischen',
  'chile|chilenisch|chilenische|chilenischen|chilenischer',
  'agypten|aegypten|egypt|egipto|agyptisch|agyptische|agyptischen|agyptischer',
  'danemark|daenemark|denmark|danisch|danische|danischen', 'norwegen|norway|norwegische|norwegisch',
  'polen|poland|polnisch|polnische|polnischer', 'ungarn|hungary|ungarisch|ungarische',
  'griechenland|greece|griechisch|griechische', 'portugal|portugiesisch|portugiesische',
  'niederlande|netherlands|holland|niederlandisch|niederlandische', 'belgien|belgium|belgisch|belgische',
  'rumanien|rumaenien|romania|rumanisch|rumanische', 'indien|india|indisch|indische',
  'vietnam|viet nam|vietnamesisch|vietnamesische', 'singapur|singapore|singapurisch',
  'hongkong|hong kong', 'taiwan|taiwanisch|taiwanische', 'philippinen|philippines|philippinisch',
  'indonesien|indonesia|indonesisch|indonesische', 'sudkorea|suedkorea|south korea|sudkoreanisch',
  'peru|peruanisch|peruanische', 'kolumbien|colombia|kolumbianisch|kolumbianische',
  'marokko|morocco|marokkanisch|marokkanische', 'tunesien|tunisia|tunesisch|tunesische',
  'israel|israelisch|israelische', 'irland|ireland|irisch|irische', 'argentinien|argentina|argentinisch|argentinische',
  'mexiko|mexico|mexikanisch|mexikanische', 'kanada|canada|kanadisch|kanadische',
  'australien|australia|australisch|australische', 'neuseeland|new zealand|neuseelandisch|neuseelandische',
  'japan|japanisch|japanische|japanischen', 'china|chinesisch|chinesische', 'thailand|thai|thailandisch|thailandische',
  'sudafrika|south africa|sudafrikanisch|sudafrikanische', 'schweden|sweden|schwedisch|schwedische',
  'frankreich|france|franzosisch|franzosische', 'italien|italy|italienisch|italienische',
  'spanien|spain|spanisch|spanische', 'vereinigte arabische emirate|vae|uae|united arab emirates',
  'turkei|tuerkei|turkey|turkiye|turkisch|turkische',
  'tschechien|czechia|czech republic|tschechische republik',
  'euroraum|eurozone|euro raum|euro zone|euro area', 'ddr|deutsche demokratische republik|east germany',
].map(group => group.split('|').map(wordKey));
const currencies: readonly { keys: RegExp; name: RegExp; area?: RegExp }[] = [
  { keys: /^(?:eur|euro)$/u, name: /\beuro\b/u },
  { keys: /^(?:dm|dem|d mark|deutsche mark)$/u, name: /\b(?:deutsche mark|dm|dem)\b/u },
  { keys: /^(?:ats|schilling|schillinge)$/u, name: /\bschilling\b/u },
  { keys: /^(?:usd|us dollar|us dollars)$/u, name: /\b(?:usd|us dollar|dollar)\b/u, area: /^(?:usa|vereinigte staaten|united states)/u },
  { keys: /^(?:gbp|britische pfund|pounds sterling|pfund sterling)$/u, name: /\b(?:pfund|pounds?|sterling|gbp)\b/u, area: /^(?:vereinigtes konigreich|grossbritannien|united kingdom|england|schottland|nordirland|wales)/u },
  { keys: /^(?:chf|schweizer franken)$/u, name: /\b(?:franken|francs?|chf)\b/u, area: /^(?:schweiz|switzerland)/u },
  { keys: /^(?:brl|real|reais)$/u, name: /\b(?:real|reais|brl)\b/u },
  { keys: /^(?:jpy|yen)$/u, name: /\b(?:yen|jpy)\b/u },
  { keys: /^(?:thb|baht)$/u, name: /\b(?:baht|thb)\b/u },
  { keys: /^(?:clp|chilenisch(?:e[snr]?)? pesos?|peso chileno)$/u, name: /\b(?:pesos?|clp)\b/u, area: /^chile$/u },
  { keys: /^(?:mxn|mexikanische pesos?)$/u, name: /\b(?:pesos?|mxn)\b/u, area: /^(?:mexiko|mexico)$/u },
  { keys: /^(?:egp|agyptische[sn]? pfund)$/u, name: /\b(?:pfund|pounds?|egp)\b/u, area: /^(?:agypten|egypt)$/u },
  { keys: /^(?:cad|kanadische dollar)$/u, name: /\b(?:dollars?|cad)\b/u, area: /^(?:kanada|canada)$/u },
  { keys: /^(?:aud|australische dollar)$/u, name: /\b(?:dollars?|aud)\b/u, area: /^(?:australien|australia)$/u },
  { keys: /^(?:pounds?|pfund)$/u, name: /\b(?:pounds?|pfund|gbp|egp|lbp|syp|sdg)\b/u },
  { keys: /^(?:usd?|dollars?)$/u, name: /\b(?:dollars?|usd|cad|aud|nzd|hkd|sgd)\b/u },
  { keys: /^pesos?$/u, name: /\b(?:pesos?|clp|mxn|ars|cop|uyu|php)\b/u },
];

type WordSet = { line: string; words: string[]; set: ReadonlySet<string> };
function lex(text: string): WordSet {
  const words = tokenize(text);
  return { line: ` ${words.join(' ')} `, words, set: new Set(words) };
}
function phrase(set: WordSet, value: string) { return set.line.includes(` ${value} `); }
const englishAreas = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
const germanAreas = new Intl.DisplayNames(['de'], { type: 'region', fallback: 'none' });
function areaLabels(country: string) {
  const label = wordKey(country);
  const code = issueArea(country).code;
  const labels = [label, ...(code ? [wordKey(germanAreas.of(code) ?? ''), wordKey(englishAreas.of(code) ?? '')] : [])].filter(Boolean);
  return new Set([...labels, ...(areaFamilies.find(group => group.some(key => labels.includes(key))) ?? [])]);
}

type Indexed = { item: Exhibit; area: ReadonlySet<string>; currency: WordSet; series: WordSet; tags: WordSet[]; sides: { side: MotifSide; text: WordSet; names: WordSet[]; meanings: SemanticIndex }[] };
export function indexMotifs(items: readonly Exhibit[]) {
  const entries: Indexed[] = items.map(item => ({ item, area: areaLabels(item.series.country), currency: lex(item.series.currency),
    series: lex(item.series.name), tags: (item.note.tags ?? []).map(lex), sides: item.sides.map(side => ({ side, text: lex(side.text), meanings: side.meanings ?? indexMeanings(side.text, side.evidence),
      names: (side.evidence ?? []).flatMap(row => row.names.map(lex)) })) }));
  const areas = new Set([...areaFamilies.flat(), ...entries.flatMap(entry => [...entry.area])]);
  const countryStarts = new Map<string, string[]>();
  const currencyStarts = new Map<string, string[]>();
  function lookup(phrases: Iterable<string>, map: Map<string, string[]>) {
    for (const text of new Set(phrases)) {
      const [first] = text.split(' ');
      if (!first) continue;
      const list = map.get(first) ?? [];
      list.push(text);
      map.set(first, list);
    }
    for (const list of map.values()) list.sort((a, b) => b.length - a.length);
  }
  lookup(areas, countryStarts);
  lookup(entries.map(entry => entry.currency.words.join(' ')), currencyStarts);
  return { entries, countryStarts, currencyStarts };
}
type Index = ReturnType<typeof indexMotifs>;
const stop = new Set('ich du mir mich bitte zeig zeige zeigen such suche suchen finde finden wo welche welcher welches was wer alle denen dessen deren darauf sich ist sind hat haben ein eine einen einem einer der die das den dem des im in mit auf und an aus von vom zum zur von jahre jahr jahren druckjahr gedruckt banknote banknoten schein scheine scheinen geldschein geldscheine geldscheinen abgebildet zu sehen please show me where with from of on the a an note notes banknotes banknote featuring depicting showing depicts with motif motifs motiv motive abbildung abbildungen zeigt zeigen drauf vorne hinten front back ruckseite rueckseite vorderseite'.split(' '));
function decimalWord(text: string) {
  // A dot followed by three digits is the German grouping convention.
  const raw = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/u.test(text) ? text.replace(/\./g, '') : text;
  const [whole, fraction = ''] = raw.replace(',', '.').split('.');
  const decimals = fraction.replace(/0+$/u, '');
  return `${whole.replace(/^0+(?=\d)/u, '')}${decimals ? `.${decimals}` : ''}`;
}
type Term = { literal: string; quoted?: true; concept?: string; typo?: string };
type Plan = { input: boolean; side?: Side; unannotated?: true; from: number; to: number; values: string[]; areas: string[]; currencies: string[]; terms: Term[][]; hint?: string };
const sidePattern = /\b(?:(?:(?:auf|an|von) (?:der|die) )?(vorderseite|ruckseite|rueckseite)|vorne|vorn|hinten|frontseite|backside|obverse|reverse|front|back|anverso|reverso|recto|verso)\b/gu;
const compareLang = new Intl.Collator('de', { sensitivity: 'base', numeric: true });
function fromQuery(index: Index, input: string): Plan {
  const plan: Plan = { input: Boolean(input.trim()), from: 1, to: 9999, values: [], areas: [], currencies: [], terms: [[]] };
  let raw = normalize(input.slice(0, 120)).replace(/[“”„]/gu, '"').replace(/[–—−]/gu, '-').replace(/€/gu, ' euro ');
  const held = new Map<string, { literal: string; number?: true }>();
  function hold(literal: string, number?: true) {
    const key = `qxq${held.size}qxq`;
    held.set(key, { literal, number });
    return ` ${key} `;
  }
  raw = raw.replace(/"([^"\n]+)"/gu, (_, value: string) => hold(wordKey(value)));
  raw = expandQueryName(raw);
  const sides = Array.from(raw.matchAll(sidePattern), (match): Side => /(?:vorder|vorn|front|obverse|anverso|\brecto\b)/u.test(match[0]) ? 'front' : 'back');
  if (new Set(sides).size > 1 || /\b(?:beidseitig|beide[n]? seiten)\b/u.test(raw)) plan.hint = 'Suche jeweils auf der Vorder- oder Rückseite. Du kannst „vorn“ oder „hinten“ dazuschreiben.';
  plan.side = sides[0];
  raw = raw.replace(sidePattern, ' ');
  for (const token of tokenize(raw)) {
    if (['vorderseite', 'ruckseite', 'rueckseite'].some(side => oneEdit(side, token))) {
      plan.hint = 'Meinst du „Vorderseite“ oder „Rückseite“? Schreib es bitte vollständig aus.';
      break;
    }
  }
  if (/\bohne (?:motiv(?:e|angabe)?|motivtext)\b/u.test(raw)) {
    plan.unannotated = true;
    raw = raw.replace(/\bohne (?:motiv(?:e|angabe)?|motivtext)\b/gu, ' ');
  }
  if (/\b(?:ohne|nicht|ausser|kein|keine|keinen)\b/u.test(raw)) plan.hint = 'Ausschlüsse werden nicht durchsucht. „Ohne Motiv“ ist als eigener Filter möglich.';
  function year(from: number, to = from) { plan.from = Math.max(plan.from, from); plan.to = Math.min(plan.to, to); return ' '; }
  raw = raw.replace(/\bzwischen\s+(\d{4})\s+und\s+(\d{4})\b|\b(\d{4})\s*(?:-|bis)\s*(\d{4})\b/gu,
    (_, a: string, b: string, c: string, d: string) => year(Number(a ?? c), Number(b ?? d)));
  raw = raw.replace(/\b(\d{4})er(?:n)?\b/gu, (_, point: string) => year(Math.floor(Number(point) / 10) * 10, Math.floor(Number(point) / 10) * 10 + 9));
  raw = raw.replace(/\b(ab|seit|vor|nach|bis|druckjahr|jahr|von|aus dem jahr)(?:\s+|:\s*)(\d{4})(?!\s*(?:euro|yen|dollar|pesos?|baht|schilling|pfund|eur|usd|brl)\b)\b/gu,
    (_, op: string, point: string) => { const n = Number(point); return op === 'ab' || op === 'seit' ? year(n, 9999) : op === 'nach' ? year(n + 1, 9999) : op === 'vor' ? year(1, n - 1) : op === 'bis' ? year(1, n) : year(n); });
  raw = raw.replace(/(^|[^\p{L}\p{N}])((?:\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?))(?=$|[^\p{L}\p{N}])/gu,
    (_, before: string, value: string) => before + hold(value, true));
  const words = tokenize(raw);
  function at(map: ReadonlyMap<string, string[]>, n: number) {
    return map.get(words[n])?.find(p => words.slice(n, n + p.split(' ').length).join(' ') === p);
  }
  function currencyAt(n: number) {
    const local = at(index.currencyStarts, n);
    if (local && local.includes(' ')) return local;
    for (let size = Math.min(4, words.length - n); size > 0; size--) {
      const value = words.slice(n, n + size).join(' ');
      if (currencies.some(rule => rule.keys.test(value))) return value;
    }
    return local;
  }
  let previous = '';
  for (let i = 0; i < words.length; i++) {
    const token = words[i];
    const saved = held.get(token);
    if (saved?.number) {
      const curr = currencyAt(i + 1);
      if (curr) { plan.values.push(decimalWord(saved.literal)); plan.currencies.push(curr); i += curr.split(' ').length; }
      else if (words[i + 1] === 'serie' || previous === 'serie') plan.terms.at(-1)?.push({ literal: wordKey(saved.literal), quoted: true });
      else if (/^\d{4}$/u.test(saved.literal)) year(Number(saved.literal));
      else plan.values.push(decimalWord(saved.literal));
    } else if (saved) {
      if (saved.literal) plan.terms.at(-1)?.push({ literal: saved.literal, quoted: true });
    } else if (token === 'oder' || token === 'or') {
      if (plan.terms.at(-1)?.length) plan.terms.push([]);
    } else {
      const area = at(index.countryStarts, i);
      const currency = currencyAt(i);
      if (area && (previous === 'aus' || previous === 'von' || !currency)) { plan.areas.push(area); i += area.split(' ').length - 1; }
      else if (currency && !stop.has(token)) { plan.currencies.push(currency); i += currency.split(' ').length - 1; }
      else if (!stop.has(token)) plan.terms.at(-1)?.push({ literal: token });
    }
    previous = token;
  }
  plan.terms = plan.terms.filter(group => group.length).map(group => group.map(term => {
    if (term.quoted) return term;
    const concept = motifConcept(term.literal);
    return { ...term, concept, typo: concept ? undefined : nearestConcept(term.literal) };
  }));
  const hasTerms = plan.terms.length || plan.areas.length || plan.currencies.length || plan.values.length || plan.side || plan.unannotated || plan.from !== 1 || plan.to !== 9999;
  if (plan.input && !hasTerms && !plan.hint) plan.hint = 'Gib ein Motiv, ein Land, einen Nennwert oder ein Druckjahr ein.';
  if (plan.from > plan.to || new Set(plan.values).size > 1) plan.hint = 'Diese Angaben widersprechen sich. Prüfe Nennwert und Druckjahr.';
  return plan;
}

/** True for precisely one insertion, deletion, substitution or adjacent transposition. */
function oneEdit(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  if (a.length > b.length) [a, b] = [b, a];
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i) === b.slice(i + 1);
  return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}
function nearestConcept(word: string) {
  if (word.length < 4 || !/^[a-z]+$/u.test(word)) return undefined;
  const swapped = new Set<string>();
  for (let n = 0; n < word.length - 1; n++) {
    if (word[n] === word[n + 1]) continue;
    const alternative = motifConcept(word.slice(0, n) + word[n + 1] + word[n] + word.slice(n + 2));
    if (alternative) swapped.add(alternative);
  }
  if (swapped.size) return swapped.size === 1 ? [...swapped][0] : undefined;
  let found: string | undefined;
  for (const [alias, concept] of semanticAliases) {
    if (alias.length < 5 || !oneEdit(word, alias)) continue;
    if (found && found !== concept) return undefined;
    found = concept;
  }
  return found;
}
function wordScore(term: Term, set: WordSet, allowPrefix: boolean, fuzzy: boolean) {
  if (term.quoted || term.literal.includes(' ')) return phrase(set, term.literal) ? 4 : 0;
  if (set.set.has(term.literal)) return 4;
  const key = german(term.literal);
  const family = aliases.get(key) ?? key;
  let score = 0;
  for (const word of set.words) {
    if (key === german(word)) return 4;
    if (family === aliases.get(german(word)) || subtype(family, word)) score = Math.max(score, 3);
    else if (allowPrefix && key.length >= 4 && /^[\p{L}]+$/u.test(key) && german(word).startsWith(key)) score = Math.max(score, 2);
    else if (fuzzy && key.length >= 5 && word.length >= 4 && /^[a-z]+$/u.test(key) && /^[a-z]+$/u.test(word) && (oneEdit(term.literal, word) || oneEdit(key, german(word)))) score = Math.max(score, 1);
  }
  return score;
}
function currencyMatches(row: Indexed, value: string) {
  // Prefer the actual currency label. Codes are only expanded by the reviewed rules.
  if (phrase(row.currency, value)) return true;
  const rule = currencies.find(item => item.keys.test(value));
  return !!rule && rule.name.test(row.currency.words.join(' ')) && (!rule.area || [...row.area].some(area => rule.area!.test(area)));
}
function sideWordScore(side: Indexed['sides'][number], term: Term, prefix: boolean, fuzzy: boolean) {
  if (term.concept) {
    const meaning = side.meanings.get(term.concept);
    if (meaning) return meaning * 3 + (side.text.set.has(term.literal) ? 2 : 0);
    if (isPersonMeaning(term.concept) || !topicOf(term.literal)) return 0;
    return side.side.tags.includes(topicOf(term.literal)!) ? 12 : 0;
  }
  if (fuzzy && term.typo && side.meanings.has(term.typo)) return 3;
  const text = wordScore(term, side.text, prefix, fuzzy);
  const names = Math.max(0, ...side.names.map(name => wordScore(term, name, prefix, fuzzy)));
  const literal = Math.max(text, names);
  const theme = !term.quoted && topicOf(term.literal);
  return theme && side.side.tags.includes(theme) ? Math.max(14, literal * 7) : literal * 7;
}
function score(row: Indexed, side: Indexed['sides'][number] | undefined, terms: Term[], fuzzy: boolean, lockedSide = false) {
  let minimum = 100;
  let total = 0;
  const exactSequence = !!side && terms.length > 1 && (phrase(side.text, terms.map(term => term.literal).join(' '))
    || side.names.some(name => phrase(name, terms.map(term => term.literal).join(' '))));
  for (const [i, term] of terms.entries()) {
    const points = side ? sideWordScore(side, term, !term.concept && i === terms.length - 1, fuzzy) : 0;
    // A tag or series name is not an image annotation (especially for an explicit side or a depicted person).
    const differentSide = !points && row.sides.some(other => other !== side && sideWordScore(other, term, false, false) >= 14);
    const personQuery = !!term.concept && isPersonMeaning(term.concept);
    const meta = differentSide || personQuery || (lockedSide && !!term.concept) || (fuzzy && !!term.typo)
      ? 0 : Math.max(wordScore(term, row.series, false, false), ...row.tags.map(tag => wordScore(term, tag, false, false)));
    if (!points && !meta) return 0;
    // Keep each requested term meaningful; prioritize the weakest part of a compound query.
    minimum = Math.min(minimum, points || meta);
    total += points || meta;
  }
  return minimum * 10000 + (exactSequence ? 500 : 0) + total;
}

function sideHits(row: Indexed, plan: Plan, theme: ThemeId | '', fuzzy: boolean): { matches: MotifSide[]; value: number } | undefined {
  const allowed = row.sides.filter(({ side }) => (!plan.side || side.side === plan.side) && (!theme || side.tags.includes(theme)));
  if ((theme === 'offen' || plan.unannotated) && row.sides.length) return undefined;
  if ((plan.side || (theme && theme !== 'offen')) && !allowed.length) return undefined;
  if (!plan.terms.length) return { matches: allowed.map(x => x.side), value: 1 };
  const candidate = (side?: Indexed['sides'][number]) => Math.max(...plan.terms.map(terms => score(row, side, terms, fuzzy, !!plan.side)));
  const scored = allowed.map(x => ({ side: x.side, value: candidate(x) })).filter(x => x.value > 0).sort((a, b) => b.value - a.value);
  if (scored.length) return { matches: scored.filter(x => x.value === scored[0].value).map(x => x.side), value: scored[0].value };
  if (allowed.length || plan.side) return undefined;
  const value = candidate();
  return value ? { matches: [], value } : undefined;
}

// Vorschläge sind bewusst getrennt von Treffern. Harte Filter werden nie gelockert.
function thematicSuggestions(eligible: Indexed[], plan: Plan, theme: ThemeId | ''): Match[] {
  if (plan.unannotated || theme === 'offen') return [];
  const branches = plan.terms.map(terms => {
    const broad = terms.map(term => ({ term, topics: term.quoted || topicOf(term.literal) ? [] : searchTopics(term.literal) }));
    return broad.some(term => term.topics.length) ? broad : [];
  }).filter(branch => branch.length);
  if (!branches.length) return [];
  return eligible.flatMap(row => {
    let best = 0;
    let match: MotifSide | undefined;
    for (const side of row.sides) {
      if ((plan.side && side.side.side !== plan.side) || (theme && !side.side.tags.includes(theme))) continue;
      for (const branch of branches) {
        let value = 0;
        let relaxed = false;
        for (const { term, topics } of branch) {
          const exact = score(row, side, [term], false, !!plan.side);
          if (exact) { value += 40; continue; }
          const close = term.concept ? nearbyMeaning(term.concept, side.meanings) : 0;
          const keepSeparate = !!term.concept && isPersonMeaning(term.concept);
          if (!close && (keepSeparate || !topics.some(topic => side.side.tags.includes(topic)))) { value = 0; break; }
          value += close || 1;
          relaxed = true;
        }
        if (relaxed && value > best) { best = value; match = side.side; }
      }
    }
    return match ? [{ value: best, entry: { ...row.item, matches: [match] } }] : [];
  }).sort((a, b) => b.value - a.value || compareLang.compare(a.entry.series.country, b.entry.series.country)
    || compareLang.compare(a.entry.note.id, b.entry.note.id)).slice(0, 6).map(row => row.entry);
}

function eligibleMotifs(rows: readonly Indexed[], plan: Plan) {
  const byBounds = plan.from !== 1 || plan.to !== 9999;
  return rows.filter(row => (!byBounds || (row.item.note.year != null && row.item.note.year >= plan.from && row.item.note.year <= plan.to))
    && (!plan.values.length || row.item.note.denomination === plan.values[0])
    && plan.areas.every(area => row.area.has(area)) && plan.currencies.every(value => currencyMatches(row, value)));
}

function canCorrect(plan: Plan) {
  return plan.terms.some(terms => terms.some(word => !word.quoted && (word.typo || word.literal.length >= 5)));
}

export function searchMotifs(index: Index, theme: ThemeId | '', query = ''): { matches: Match[]; similar: boolean; hint?: string; suggestions?: Match[] } {
  const plan = fromQuery(index, query);
  if (plan.hint) return { matches: [], similar: false, hint: plan.hint };
  const eligible = eligibleMotifs(index.entries, plan);
  const run = (fuzzy: boolean) => eligible.flatMap(row => {
    const hit = sideHits(row, plan, theme, fuzzy);
    return hit ? [{ value: hit.value, entry: { ...row.item, matches: hit.matches } }] : [];
  }).sort((a, b) => b.value - a.value || (plan.input ? (b.entry.note.year ?? 0) - (a.entry.note.year ?? 0)
    || compareLang.compare(a.entry.series.country, b.entry.series.country) || compareLang.compare(a.entry.note.id, b.entry.note.id) : 0));
  const strict = run(false);
  if (strict.length) return { matches: strict.map(x => x.entry), similar: false };
  const corrected = canCorrect(plan) ? run(true) : [];
  if (corrected.length) return { matches: corrected.map(x => x.entry), similar: true };
  return { matches: [], similar: false, suggestions: thematicSuggestions(eligible, plan, theme) };
}

/** The existing search boxes keep their layouts; related suggestions are not mixed into hits. */
export function searchBanknoteIndex(index: Index, query: string, literal: (item: Exhibit) => boolean,
  inScope: (item: Exhibit) => boolean = () => true, motifHits?: Set<string>): Set<string> {
  const plan = fromQuery(index, query);
  const text = normalize(query);
  const explicit = !!(plan.side || plan.unannotated || (plan.values.length && (plan.currencies.length || plan.areas.length)))
    || /["„“”]|\b(?:ohne|nicht|ausser|kein(?:e|en)?|beidseitig|vorderseite|r(?:u|ue)ckseite|vorn[e]?|hinten)\b/u.test(text)
    || /^(?:ab|seit|vor|nach|bis)\s+\d{4}\b/u.test(text.trim())
    || /(?:\b(?:druckjahr|zwischen)\b|\b\d{4}\s*(?:-|–|—|bis)\s*\d{4}\b|\b\d{4}ern?\b)/u.test(text)
    || plan.terms.some(branch => branch.some(term => !!term.concept || !!topicOf(term.literal) || searchTopics(term.literal).length > 0));
  const rows = index.entries.filter(row => inScope(row.item));
  const ids = new Set<string>();
  if (!explicit) for (const { item } of rows) { if (literal(item)) ids.add(item.note.id); }
  if (plan.hint) return ids;
  const eligible = eligibleMotifs(rows, plan);
  function addMatches(fuzzy: boolean) {
    for (const row of eligible) {
      const id = row.item.note.id;
      if (!motifHits && ids.has(id)) continue;
      const hit = sideHits(row, plan, '', fuzzy);
      if (!hit) continue;
      ids.add(id);
      if (motifHits && row.sides.some(side => hit.matches.includes(side.side) && plan.terms.some(terms =>
        score(row, side, terms, fuzzy, !!plan.side) > 0 && terms.some((term, index) =>
          sideWordScore(side, term, !term.concept && index === terms.length - 1, fuzzy) > 0)))) motifHits.add(id);
    }
  }
  addMatches(false);
  if (!ids.size && canCorrect(plan)) addMatches(true);
  return ids;
}
