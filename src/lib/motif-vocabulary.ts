import type { ThemeId } from './motifs.ts';

// Reviewed, directional concept graph. A fox is an animal, but an animal is not necessarily a fox.
// Format: concept | parents | German and optional foreign aliases (already normalized).
const rules = `
person||person personen menschen mensch leute personlichkeiten people persons human humans persona personas
frau|person|frau frauen woman women femme femmes mujer mujeres mulher mulheres
mann|person|mann mannes manns manner mannern mannen maenner maennern man men homme hommes hombre hombres homem homens
kind|person|kind kindes kinds kinder kindern child children enfant enfants nino ninos ninas
madchen|kind|madchen maedchen girls girl madel
junge|kind|junge jungen bub buben boy boys
portrat|person|portrat portrats portraet portraets portrait portraits bildnis bildnisse selbstportrat selbstportrait selbstportraet konterfei retrato retratos
buste|person skulptur|buste busten bueste bust busts bueste busto bustos
konigin|frau herrscher|konigin koniginnen koenigin queen queens reina reinas konigsgemahlin
konig|mann herrscher|konig konige koenig king kings rey reyes
kaiserin|frau herrscher|kaiserin empress empresses
kaiser|mann herrscher|kaiser emperor emperors emperador
herrscher|person|herrscher herrscherin monarch monarchin monarchs regent regentin regents
prinzessin|frau person|prinzessin prinzessinnen princess princesses princesa
prinz|mann person|prinz prinzen prince princes principe
pharao|herrscher|pharao pharaonen pharaoh pharaohs
kunstler|person|kunstler kunstlerin kunstlerinnen artist artists artista artistas
maler|kunstler|maler malerin malerinnen painter painters pintor pintora kupferstecher kupferstecherin
schriftsteller|kunstler|schriftsteller schriftstellerin autor autorin autorinnen writer writers author authors escritor escritora romancier romanciere
poet|schriftsteller|dichter dichterin dichterinnen poet poets poetin poetas lyriker lyrikerin
musiker|kunstler|musiker musikerin musikerinnen musician musicians
komponist|musiker|komponist komponisten komponistin komponistinnen composer composers
sanger|musiker|sanger sangerin sangerinnen saenger saengerin singer singers opernsangerin opernsanger
schauspiel|kultur|schauspiel theater theatre theaterstuck buehne buhne
schauspieler|kunstler|schauspieler schauspielerin schauspielerinnen actor actors actress actresses filmstar filmstars
wissenschaftler|person|wissenschaftler wissenschaftlerin scientist scientists forscher forscherin naturforscher naturforscherin
mathematiker|wissenschaftler|mathematiker mathematikerin mathematician mathematicians
mediziner|wissenschaftler|mediziner medizinerin arzt arzte arztin doctor doctors
politiker|person|politiker politikerin staatsmann staatsmanner staatsfrau statesman staatsprasident staatsprasidentin
soldat|person|soldat soldaten soldatin soldier soldiers krieger kriegerin warrior warriors
unterrichten|person|lehrer lehrerin lehrerinnen teacher teachers educator padagoge padagogin
skulptur|kultur|skulptur skulpturen statue statuen statua sculpture sculptures statues standbild standbilder bildhauerei
allegorie|symbol|allegorie allegorien personifikation personifikationen allegory
religion||religion glaubensmotiv
heiligtum|religion gebaude|heiligtum heiligtumer sakralbau sakralbauten gotteshaus gotteshauser
kirche|heiligtum|kirche kirchen church churches iglesia iglesias
kathedrale|kirche|kathedrale kathedralen dom dome cathedral cathedrals basilika
moschee|heiligtum|moschee moscheen mosque mosques mezquita mezquitas
synagoge|heiligtum|synagoge synagogen synagogue
kloster|heiligtum|kloster klosterkirche abtei klosteranlage monastery monasteries abbey
  
tempel|heiligtum|tempel tempelanlage temples temple templo pagode pagoden
gebaude|architektur|gebaude gebaeude bauwerk bauwerke haus hauser hausern building buildings edifice
architektur||architektur architecture
brucke|architektur|brucke brucken bruecke bruecken bridge bridges puente pont
viadukt|brucke|viadukt viadukte viaduct viaducts
fenster|architektur|fenster windows window ventana ventanas
portal|architektur|portal portale tor tore stadttor stadttore gateway gateways
leuchtturm|gebaude|leuchtturm leuchtturme lighthouse lighthouses faro
schloss|gebaude|schloss schlosser schloesser schlosse palast palaste palaces palace palacio palais chateau
burg|gebaude|burg burgen festung festungen fortress fortresses
pyramide|architektur|pyramide pyramiden pyramid pyramids piramide
stadt|architektur|stadt stadte city cities stadtansicht stadtbild skyline stadtsilhouette altstadt
turm|gebaude|turm turme tuerm tower towers fernsehturm kirchturm
parlament|gebaude|parlament parlamentsgebaude parliament
rathaus|gebaude|rathaus townhall cityhall
denkmal|architektur|denkmal denkmaler memorial monument monuments
museum|gebaude|museum museen museums
bahnhof|gebaude schiene|bahnhof bahnhofe bahnhoefe trainstation
verkehr||verkehr verkehrsmittel unterwegs transport transportation fahrzeuge fahrzeug
strasse|verkehr|strassenverkehr strasse strassen roadverkehr
motorwagen|strasse|auto autos automobil automobile automobils pkw kraftwagen kraftfahrzeug car cars oldtimer
bus|strasse|bus busse autobus omnibus coach
lastwagen|strasse|lastwagen lastkraftwagen lkw truck trucks camion
kutsche|strasse|kutsche kutschen pferdekutsche horsecarriage carriage coachwagon
fahrrad|strasse|fahrrad fahrrader radfahrer bicycle bicycles
schiene|verkehr|eisenbahn eisenbahnen schienenverkehr railway railways railroad
zug|schiene|zug zuge zuege bahnzug train trains
lok|zug|lokomotive lokomotiven lok dampflok dampflokomotive locomotive locomotives
strassenbahn|schiene|strassenbahn strassenbahnen tram trams
schiff|verkehr|schiff schiffe schiffen schifffahrt ship ships vessel vessels navio barco
boot|schiff|boot boote booten boat boats bote
segelschiff|schiff|segelschiff segelschiffe bark barke fregatte fregatten segler schooner
segelboot|boot segelschiff|segelboot segelboote sailboat sailboats
kanu|boot|kanu kanus kajak kajaks canoe canoes kayak kayaks
kriegsschiff|schiff|kriegsschiff kriegsschiffe warship warships
flug|verkehr|luftfahrt aviation flight
flugzeug|flug|flugzeug flugzeuge flieger airplane airplanes aircraft plane planes avion doppeldecker
ballon|flug|ballon ballons heissluftballon balloon balloons luftballon
raumfahrt|technik|raumfahrt weltraum space astronaut astronauten astronautin
technik||technik technology
mikroskop|technik|mikroskop mikroskope microscope microscopes
astronomie|technik|astronomie astronomy sternwarte observatorium
fernrohr|astronomie|fernrohr fernrohre teleskop teleskope telescope telescopes
satellit|raumfahrt|satellit satelliten satellite satellites
rakete|raumfahrt|rakete raketen rocket rockets
landschaft|natur|landschaft landschaften landscape landscapes paisaje paysages panoramablick
natur||natur nature
berg|landschaft|berg berge bergen mountain mountains gebirge berggipfel berglandschaft bergkette alpen
vulkan|berg|vulkan vulkane volcano volcanoes volcan
vulkanlandschaft|vulkan landschaft|vulkanlandschaft vulkanlandschaften
fels|landschaft|fels felsen felskulisse kalksteinformationen rock rocks
wasser|natur|wasser water eaux gewasser gewaesser
fluss|wasser|fluss flusse fluessen flussen flusslauf flusslaufe river rivers rio flusslandschaft
wasserfall|wasser|wasserfall wasserfalle wasserfaelle waterfall waterfalls cascada
see|wasser|see seen bergsee lake lakes lago
meer|wasser|meer meere sea seas ocean oceans ozean ozeane nordsee pazifik atlantik
welle|wasser|welle wellen wave waves
kuste|landschaft meer|kuste kusten kueste kuesten meereskuste kuestenlinie coast coasts seashore
insel|landschaft|insel inseln island islands isla ile
wald|landschaft pflanze|wald walder forest forests forst woodland
regenwald|wald|regenwald regenwalder urwald tropenwald rainforest rainforests
wuste|landschaft|wuste wusten wueste wuesten desert deserts
pflanze|natur|pflanze pflanzen pflanzenmotiv vegetation flora plant plants
baum|pflanze|baum baume baeume tree trees baumgruppe
laubbaueme|baum|ahorn eiche buche birke
nadelbaume|baum|fichte tanne kiefer pinie zeder
palme|baum|palme palmen palm palms
rose|blume|rose rosen roses
iris|blume|iris schwertlilie schwertlilien
nelke|blume|nelke nelken carnation
tulpe|blume|tulpe tulpen tulip tulips
mohn|blume|mohn mohnblume mohnblumen mohnblute mohnbluten poppy
park|landschaft|park parke parks nationalpark nationalparks naturpark
blume|pflanze|blume blumen blute bluten bluete blueten flower flowers floral floren flor flores copihue
orchidee|blume|orchidee orchideen orchid orchids
lotus|blume|lotus lotusblute lotusblume lotos lotosblute
blauregen|blume pflanze|blauregen glyzinie glyzinien wisteria
kirschblute|blume|kirschblute kirschbluten kirschbluete sakura
blatt|pflanze|blatt blatter blattwerk laub leaf leaves ahornblatt eichenblatt
obst|pflanze|obst frucht fruchte fruit fruits
nutzpflanze|pflanze|nutzpflanze nutzpflanzen getreide mais kaffee zuckerrohr reis tabak
   
tier||tier tiere tieren tierart tierarten tierwelt animal animals fauna animaux animales animais
saugetier|tier|saugetier saugetiere saeuger mammal mammals
katze|saugetier|katze katzen cat cats feline
hauskatze|katze|hauskatze hauskatzen
raubkatze|katze|raubkatze raubkatzen grosskatze grosskatzen wildkatze bigcat
lowe|raubkatze|lowe lowen loewe loewen lion lions leone leon
jaguar|raubkatze|jaguar jaguare jaguars
panther|raubkatze|panther panteras
leopard|raubkatze|leopard leoparden leopards
puma|raubkatze|puma pumas mountainlion
gepard|raubkatze|gepard geparden cheetah cheetahs
tiger|raubkatze|tiger tigers tigres
hund|hundartige|hund hunde hunden dog dogs perro
wolf|hundartige|wolf wolfe woelfe manenwolf mahnenwolf wolfes wolves lobo
fuchs|hundartige|fuchs fuchse fuechse fox foxes
pferd|pferdeartige|pferd pferde pferden horse horses hengst stute rossen ross
zebra|pferdeartige|zebra zebras
pferdeartige|saugetier|pferdeartige
hundartige|saugetier|hundartige canidae
rind|saugetier|rind rinder kuh kuhe kuehe stier ochse rindvieh cattle cow cows
bison|rind|bison bisons
buffel|rind|buffel bueffel buffalo buffalos
hirsch|saugetier|hirsch hirsche rehbock reh rehe deer rentier rentiere reindeer elch elche moose
antilope|saugetier|antilope antilopen gazelle gazelles
schaf|saugetier|schaf schafe lamm sheep
ziege|saugetier|ziege ziegen gemsbock steinbock goat goats ibex
bar|saugetier|bar baren baer barenart bear bears panda pandabar pandabaer eisbar braunbar
kamel|saugetier|kamel kamele dromedar camel camels
wal|saugetier meerestier|wal wale waal walarten walarten whale whales grauwal blauwal buckelwal orca schwertwal
robbe|saugetier meerestier|robbe robben seehund seehunde seelowe seal seals
delfin|saugetier meerestier|delfin delfine delphin delphine dolphin dolphins
primat|saugetier|primat primaten affe affen monkey monkeys makake gorilla schimpanse lowenaffchen lowenaeffchen lowenaffe tamarin
wildtier|tier|wildtier wildtiere
elefant|saugetier|elefant elefanten elephanten elephant elephants
nashorn|saugetier|nashorn nashorner rhino rhinoceros
giraffe|saugetier|giraffe giraffen giraffes
kanguru|saugetier|kanguru kangurus kaenguru kangaroo kangaroos
koala|saugetier|koala koalas koalabar
vogel|tier|vogel vogelart vogelarten vogeln voegel birds bird aves
raubvogel|vogel|raubvogel raubvogelart greifvogel raptor raptors
adler|raubvogel|adler eagles eagle seeadler steinadler fischadler weisskopfseeadler
falke|raubvogel|falke falken falcon falcons neuseelandfalke
geier|raubvogel|geier bartgeier kondor condor vulture vultures
papagei|vogel|papagei papageien parrot parrots ara aras macaw macaws grunflugelara hyazinthara kakadu wellensittich sittich periquito
kolibri|vogel|kolibri kolibris hummingbird hummingbirds
eule|raubvogel|eule eulen owl owls uhu schleiereule
ente|vogel|ente enten whio neuseelandente duck ducks stockente
reiher|vogel|reiher silberreiher graureiher heron herons egret egrets
pinguin|vogel meerestier|pinguin pinguine penguin penguins gelbaugenpinguin
kranich|vogel|kranich kraniche crane cranes mandschurenkranich mandschurenkraniche
fasan|vogel|fasan fasane pheasant pheasants
gans|vogel|kanadagans gans ganse goose geese
schwan|vogel|schwan schwane swan swans
sperlingsvogel|vogel|spatz spatzen meise meisen sperling sperlinge kokako
tukan|vogel|tukan toucan
eisvogel|vogel|eisvogel kingfisher
specht|vogel|specht woodpecker
quetzal|vogel|quetzal quetzals
pelikan|vogel|pelikan pelikane pelican
storch|vogel|storch storche stork
taube|vogel|taube tauben dove
emu|vogel|emu emus
strauss|vogel|strauss straussen ostrich
kiwi|vogel|kiwivogel kiwivogelart
reptil|tier|reptil reptilien reptile reptiles
schildkrote|reptil|schildkrote schildkroten schildkroete turtle turtles tortoise karettschildkrote karettschildkroete
schlange|reptil|schlange schlangen snake snakes kobra cobra
krokodil|reptil|krokodil krokodile crocodile crocodiles alligator kaiman
amphibie|tier|amphibie amphibien amphibian amphibia amphibians
axolotl|amphibie|axolotl axolotls
frosch|amphibie|frosch frosche froesche frog frogs
meerestier|wassertier|meerestier meerestiere marineanimal
wassertier|tier|wassertier wassertiere aquaticanimal
fisch|wassertier|fisch fische fischen fish fishes zackenbarsch zackenbarsche forelle forellen lachs lachse kabeljau karpfen barsch
hai|fisch meerestier|hai haie shark sharks
seepferdchen|fisch|seepferdchen seahorse seahorses
muschel|meerestier|muschel muscheln seeschnecke nautilus seashell shell
koralle|meerestier|koralle korallen coral corals
insekt|tier|insekt insekten insect insects
schmetterling|insekt|schmetterling schmetterlinge falter nachtpfauenauge butterfly butterflies monarchfalter streckfuss
raupe|insekt|raupe raupen caterpillar caterpillars
biene|insekt|biene bienen hummel hummeln bee bees bumblebee
libelle|insekt|libelle libellen dragonfly
kunst|kultur|kunst kunstwerk kunstwerke art artwork
kultur||kultur culture
bild|kunst|bild zeichnung gemalde gemaelde malerei painting paintings aquarell holzschnitt stich kupferstich gravur
musik|kultur|musik music noten notenblatt partitur musikmotiv instrument instrumente
klavier|musik|klavier klaviere piano pianos flugel konzertflugel konzertfluegel
geige|musik|violine violinen geige geigen violin violins
buch|kultur|buch bucher buecher worterbuch woerterbuch romane handschrift manuskript schriftrolle literatur book books
sport||sport sports sportler sportlerin athletes athlete
symbol||symbol symbole symbols zeichen
wappen|symbol|wappen staatswappen wappenschild coatofarms emblem
siegel|symbol|siegel seal coatofarmsseal
flagge|symbol|flagge flaggen fahne fahnen nationalflagge flag flags bandera banderas
karte|symbol|karte karten landkarte landkarten weltkarte europakarte stadtplan map maps
krone|symbol|krone kronen crown crowns
stern|symbol|stern sterne stars star sternbild sternbilder
sicherheitsmerkmal|symbol|sicherheitsmerkmal sicherheitsmerkmale sicherheitsmotiv
hologramm|sicherheitsmerkmal|hologramm hologramme hologram holograms
wasserzeichen|sicherheitsmerkmal|wasserzeichen watermark watermarks
portratfenster|sicherheitsmerkmal|portratfenster portraetfenster
ornament|symbol|ornament ornamente muster guilloche guillochen rosette rosetten
`;

export const normalizedMotif = (s: string) => s.toLowerCase().replace(/ß/gu, 'ss').normalize('NFKD').replace(/\p{M}/gu, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const vocabulary = new Map<string, string>();
const parents = new Map<string, string[]>();
for (const line of rules.trim().split('\n')) {
  if (!line.trim()) continue;
  const [id, links, words] = line.trim().split('|');
  parents.set(id, links.split(' ').filter(Boolean));
  for (const word of [id, ...words.split(' ')]) {
    // Exact duplicates belong to the first, more specific concept above.
    if (!vocabulary.has(word)) vocabulary.set(word, id);
  }
}
// Explicitly reviewed compounds only; in particular, “Löwenzahn” and “Löwenäffchen” are not lions.
const compounds: [RegExp, string][] = [
  [/^(?:weisskopf|fisch|stein|see|schlangen|zwerg|schrei)adler(?:n)?$/u, 'adler'],
  [/^(?:bogen|stein|holz|stahl|hange|haenge|seil|beton|klapp|eisenbahn|kanal|schragseil|fus[s]?ganger|oresund|zug|karls|london)bruck(?:e|en)$/u, 'brucke'],
  [/^(?:meeres|sumpf|wasser|riesen|leder|lands)schildkrot(?:e|en)$/u, 'schildkrote'],
  [/^(?:felsen|berg|fahr|dampf|frachtschiff|segelschiff|wasser)boot(?:e|en)?$/u, 'boot'],
  [/^(?:regen|misch|laub|nadel|tropen|ur|mangroven)wald(?:er)?$/u, 'wald'],
  [/^(?:lowen|pust|lowen|loewen)zahn(?:e)?$/u, 'blume'],
  [/^(?:mount|mont|montanha)$/u, 'berg'],
  [/^(?:segel|dampf|fracht|fischer|forschungs|passagier|container|schaufelrad|kreuzfahrt)schiff(?:e)?$/u, 'schiff'],
  [/^(?:motor|fischer|ruder|rettungs|tret|u)boot(?:e)?$/u, 'boot'],
  [/^(?:front|rueck)?portr(?:at|aet|ait)s?$/u, 'portrat'],
];
export function motifConcept(word: string) {
  return vocabulary.get(word) ?? compounds.find(([re]) => re.test(word))?.[1];
}
export type SemanticEvidence = { words: readonly string[]; weight?: number };
export type SemanticIndex = Map<string, number>;
const personLabels = new Set(['frau', 'mann', 'kind', 'madchen', 'junge', 'konigin', 'konig', 'kaiser', 'kaiserin', 'prinzessin', 'prinz', 'herrscher', 'pharao', 'person', 'portrat', 'buste', 'soldat', 'kunstler', 'maler', 'schriftsteller', 'poet', 'musiker', 'komponist', 'sanger', 'schauspieler', 'wissenschaftler', 'mathematiker', 'mediziner', 'politiker', 'unterrichten']);
const lexicalRoles = new Set(['kunstler', 'maler', 'schriftsteller', 'poet', 'musiker', 'komponist', 'sanger', 'schauspieler', 'wissenschaftler', 'mathematiker', 'mediziner', 'politiker', 'unterrichten', 'soldat', 'herrscher', 'pharao']);
const depictionPrefix = /^(?:eine[rmn]?|ein(?:em|en|es)?|der|die|das|von|of|de|del|the|a|an|les?|la|des|et|und|zwei|mehrere|drei|portrat(?:s)?|portraet|portrait|portraits|bildnis|buste|bueste|statue|skulptur|kopf|figur|darstellung|abbildung|abbild|retrato|efigie|historische|alte|junge|alter|alte[nr]|weibliche[nrsm]?|mannliche[nrsm]?|maennliche[nrsm]?|female|male)(?: |$)/u;
const contextOnly = /\b(?:sicherheitsmotiv|portratfenster|wasserzeichen|watermark|hologramm?|holografisch|mikroschrift|microprint|seriennummer|unterschrift|signatur|signature|zitat|quote|spruch|titel|sprichwort|gewidmet|benannt|benutzte|lehrte|nach einem|nach dem|entworfen|gestaltet von|designed by|signiert von)\b/u;
const feminineRoles = /^(?:schriftsteller|dichter|maler|kupferstecher|naturforscher|musiker|komponist|pianist|sanger|saenger|opernsanger|schauspieler|kunstler|wissenschaftler|forscher|mathematiker|arzt|lehrer|padagog|politik|politiker|prasident|staatsprasident|kaiser|arbeiter|bauer|soldat|tanzer|gouverneur)in(?:nen)?$/u;
const safePersonWords = /^(?:frau(?:en)?|woman|women|femmes?|mujer(?:es)?|mulher(?:es)?|mann|mannern?|maennern?|man|men|hommes?|hombres?|homens?|mutter|muttern|vater|vatern|mother|mothers|father|fathers)$/u;

function add(result: SemanticIndex, concept: string, weight: number) {
  if ((result.get(concept) ?? 0) >= weight) return;
  result.set(concept, weight);
  for (const parent of parents.get(concept) ?? []) add(result, parent, Math.max(2, weight - 1));
}
export function expandQueryName(s: string) {
  return s
    .replace(/\b(?:weibliche[nrsm]?|female)\s+(?:person(?:en)?|mensch(?:en)?)\b/gu, 'frau')
    .replace(/\b(?:mannliche[nrsm]?|maennliche[nrsm]?|male)\s+(?:person(?:en)?|mensch(?:en)?)\b/gu, 'mann')
    .replace(/\b(?:weibliche[nrsm]?|female|frauen)(?:[- ]?)(portr(?:at|aet|ait)s?|bildnis|kopf|buste|bueste)\b/gu, 'frau $1')
    .replace(/\b(?:mannliche[nrsm]?|maennliche[nrsm]?|male|manner|maenner)(?:[- ]?)(portr(?:at|aet|ait)s?|bildnis|kopf|buste|bueste)\b/gu, 'mann $1')
    .replace(/\b(frauen|manner|maenner)\s*(motiv|figur)(?:e|en)?\b/gu, '$1')
    .replace(/\b(frau|mann) kopf\b/gu, '$1 portrat');
}
export function indexMeanings(text: string, evidence: readonly SemanticEvidence[] = []): SemanticIndex {
  const result: SemanticIndex = new Map();
  for (const group of evidence) for (const word of group.words) {
    const concept = motifConcept(normalizedMotif(word));
    if (concept) add(result, concept, group.weight ?? 9);
  }
  for (const part of text.split(/[;,.!?·\n]+|\s+[–—]\s+/u)) {
    const line = expandQueryName(normalizedMotif(part));
    if (!line) continue;
    const individual = line.split(/\s+(?:und|sowie|neben|mit)\s+/u);
    for (const clause of individual) {
      const tokens = clause.split(' ');
      const sensitive = contextOnly.test(clause) || /\b(?:ohne|kein(?:e|en|er)?|nicht|not|no|without|frauenrechte|women s rights)\b/u.test(clause);
      const securityAt = tokens.findIndex(word => /^(?:hologramm?|wasserzeichen|watermark|mikroschrift|windowed)$/u.test(word));
      const depiction = /\b(?:portr(?:at|aet|ait)s?|bildnis|buste|bueste|retrato|skulptur|statue|figur|abbildung|kopf)\b/u.test(clause);
      let subject = clause;
      while (depictionPrefix.test(subject)) subject = subject.replace(depictionPrefix, '').trimStart();
      const [first] = subject.split(' ');
      tokens.forEach((token, index) => {
        const concept = motifConcept(token);
        if (concept && !personLabels.has(concept)) { add(result, concept, 7); return; }
        if (sensitive || (securityAt >= 0 && index > securityAt)) return;
        if (concept === 'portrat' || concept === 'buste') { add(result, concept, 8); return; }
        const role = lexicalRoles.has(concept ?? '') || feminineRoles.test(token) || safePersonWords.test(token) || (concept && personLabels.has(concept));
        const nounPhrase = safePersonWords.test(token) && /^(?:eine[nr]?|ein(?:en|em)?|zwei|mehrere|drei|two|three|a)$/u.test(tokens[index - 1] ?? '');
        if (!role || (token !== first && !depiction && !nounPhrase)) return;
        // “King Street”, “Isle of Man”, signatories and building names are not depicted people.
        if (/\b(?:m[\p{L}]*moschee|moschee|museum|bibliothek|university|universitat|bridge|brucke|tower|street|college|frauenrechte|bewegung|bewegungen|quot(?:e|ation))\b/u.test(clause) && !depiction) return;
        if (/\b(?:isle of man|man from snowy river)\b/u.test(clause)) return;
        if (feminineRoles.test(token)) add(result, 'frau', depiction ? 9 : 7);
        if (/^(?:mutter(?:n)?|mother(?:s)?)$/u.test(token)) add(result, 'frau', 7);
        if (/^(?:vater(?:n)?|father(?:s)?)$/u.test(token)) add(result, 'mann', 7);
        if (concept) add(result, concept, depiction ? 9 : 7);
      });
    }
  }
  return result;
}
const themeFor: [string, ThemeId][] = [
  ['tier','tiere'], ['natur','natur'], ['person','menschen'], ['architektur','architektur'], ['technik','technik'],
  ['verkehr','unterwegs'], ['kultur','kultur'], ['sport','kultur'], ['symbol','symbole'],
];
export function semanticThemes(values: SemanticIndex) {
  return themeFor.filter(([key]) => values.has(key)).map(([, theme]) => theme);
}
export function themeForConcept(concept: string) { const values: SemanticIndex = new Map(); add(values, concept, 8); return semanticThemes(values); }
export function nearbyMeaning(concept: string, evidence: SemanticIndex) {
  if (concept === 'frau' || concept === 'mann') return evidence.has('person') && !evidence.has(concept === 'frau' ? 'mann' : 'frau') && !evidence.has('kind') ? 6 : 0;
  const seen = new Set([concept]);
  let frontier = [concept];
  for (let depth = 1; depth <= 5 && frontier.length; depth++) {
    frontier = [...new Set(frontier.flatMap(x => parents.get(x) ?? []))].filter(x => !seen.has(x));
    if (frontier.some(x => evidence.has(x))) return 25 - depth * 4;
    for (const node of frontier) seen.add(node);
  }
  return 0;
}
export function isPersonMeaning(concept: string) { return personLabels.has(concept); }
export const semanticAliases = [...vocabulary];
