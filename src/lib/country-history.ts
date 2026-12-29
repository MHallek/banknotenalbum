// Redigierte Texte für die Länderinfo. Quellen stehen direkt beim jeweiligen Beitrag.
type CountryStory = { lead: string; body: string; sources: readonly { name: string; url: string }[] };
const stories: Readonly<Record<string, CountryStory | undefined>> = {
  "iso:DE": {
    "lead": "Die ersten D-Mark-Scheine reisten in Holzkisten über den Atlantik.",
    "body": "Sie waren Ende 1947 in den USA gedruckt worden und kamen unter dem Decknamen „Bird Dog“ über Bremerhaven nach Frankfurt. Bei der Währungsreform am 20. Juni 1948 wurde das neue Geld in den drei westlichen Besatzungszonen unter anderem an Lebensmittelkartenstellen ausgegeben. Eine der Kisten ist im Geldmuseum Xanten-Wardt erhalten: Ihre späteren Beschriftungen für Glas und Porzellan erzählen, wofür sie nach dem Geldtransport benutzt wurde.",
    "sources": [
      {
        "name": "Geldmuseum Xanten-Wardt",
        "url": "https://geldmuseum-xanten-wardt.de/2023/09/01/september-2023-operation-bird-dog/"
      }
    ]
  },
  "text:ddr": {
    "lead": "Das DDR-Papiergeld sollte nach der Währungsunion unter Tage verrotten.",
    "body": "Nachdem die D-Mark 1990 das DDR-Papiergeld als Zahlungsmittel abgelöst hatte, lagerte die Staatsbank Berlin die alten Scheine in Stollen bei Halberstadt. Jahre später tauchten ungewöhnliche Scheine auf dem Sammlermarkt auf, darunter nie offiziell ausgegebene Banknoten. Ein Einbruch zeigte, dass sich das Papier viel langsamer zersetzt hatte als erhofft. 2002 ließ die KfW, die Rechtsnachfolgerin der Staatsbank Berlin, die eingelagerten Scheine herausholen und verbrennen.",
    "sources": [
      {
        "name": "DDR Museum",
        "url": "https://www.ddr-museum.de/de/blog/2025/endlich-westgeld-die-waehrungsunion-vom-1-juli-1990"
      },
      {
        "name": "Geldmuseum Xanten-Wardt",
        "url": "https://geldmuseum-xanten-wardt.de/2024/09/01/september-2024-der-banknotenkrimi-von-halberstadt/"
      }
    ]
  },
  "text:euroraum": {
    "lead": "Die Brücken auf den ersten Euro-Scheinen waren keine echten Bauwerke.",
    "body": "Als die Scheine 2002 in Umlauf kamen, zeigte Robert Kalinas Entwurf charakteristische Baustile verschiedener Epochen statt nationaler Wahrzeichen. Fenster und Tore stehen für Offenheit und Zusammenarbeit, die Brücken für Verständigung innerhalb Europas und mit dem Rest der Welt. Die ab 2013 ausgegebene Europa-Serie übernahm die Idee und ergänzte in zwei Sicherheitsmerkmalen das Porträt der mythologischen Europa.",
    "sources": [
      {
        "name": "Europäische Zentralbank",
        "url": "https://www.ecb.europa.eu/euro/banknotes/current/design/html/index.de.html"
      }
    ]
  },
  "iso:BR": {
    "lead": "Brasiliens Real-Scheine erzählen auf einer Seite von der Republik, auf der anderen von der heimischen Tierwelt.",
    "body": "Der Real löste 1994 den Cruzeiro Real ab. Auf der Vorderseite steht eine Frauenfigur für die Republik; auf den Rückseiten finden sich Tiere wie der Kolibri. Das war ein sichtbarer Bruch mit früheren Scheinen und lenkte zugleich den Blick auf Brasiliens Natur. Die zweite Banknotenfamilie griff die Bildsprache ab 2010 wieder auf, ergänzte modernere Sicherheitsmerkmale und machte die Scheine unter anderem durch unterschiedlich große Formate leichter unterscheidbar.",
    "sources": [
      {
        "name": "Banco Central do Brasil: Geld im Umlauf",
        "url": "https://www.bcb.gov.br/pre/surel/reladmbc/2012/o-banco-central-do-brasil-e-a-sociedade/cidadania-e-sistema-financeiro/dinheiro-em-circulacao.html"
      },
      {
        "name": "Banco Central do Brasil: Zweite Serie",
        "url": "https://www.bcb.gov.br/novasnotas/index.html"
      }
    ]
  },
  "iso:US": {
    "lead": "Im amerikanischen Bürgerkrieg brachte die Regierung die sogenannten „Greenbacks“ in Umlauf.",
    "body": "Zuvor gaben viele Banken eigene Noten aus. Weiter entfernt vom Ausgabebankhaus wurden sie oft nur mit Abschlag oder gar nicht angenommen. 1862 ermächtigte der Kongress das Finanzministerium zur Ausgabe von Papiergeld, um Kriegsausgaben zu finanzieren. Diese Greenbacks ließen sich nicht in Gold oder Silber einlösen. Die Bankgesetze von 1863 und 1864 schufen daneben einen Rahmen für bundesweit zugelassene Banken, deren Noten mit Staatsanleihen gedeckt waren.",
    "sources": [
      {
        "name": "Federal Reserve History",
        "url": "https://www.federalreservehistory.org/essays/national-banking-acts"
      }
    ]
  },
  "iso:GB": {
    "lead": "Ein nachgeahmter englischer Geldschein wurde 1819 zum Protest gegen die Todesstrafe.",
    "body": "Als 1797 wegen einer Bankenpanik der Umtausch von Banknoten in Gold ausgesetzt wurde, gab die Bank of England erstmals Scheine mit kleinen Nennwerten heraus. Viele Menschen kannten sich mit Papiergeld nicht aus; Fälschungen nahmen zu. Der Zeichner George Cruikshank protestierte gegen die harten Strafen, indem er eine satirische Banknote entwarf. Statt des Chefkassierers stand darauf der Name des ehemaligen Henkers Jack Ketch.",
    "sources": [
      {
        "name": "Bank of England Museum",
        "url": "https://www.bankofengland.co.uk/museum/online-collections/blog/inimitable-notes-the-quest-for-the-perfect-banknote"
      }
    ]
  },
  "iso:CH": {
    "lead": "Mit der siebten Schweizer Banknotenserie konnte niemand einkaufen.",
    "body": "Roger und Elisabeth Pfund hatten den Gestaltungswettbewerb für die sechste Serie gewonnen. Die Nationalbank entschied sich für jene Ausgabe dennoch für andere Entwürfe; das Ehepaar Pfund gestaltete stattdessen die siebte Serie von 1984. Auf einem der Entwürfe sind der Mathematiker Leonhard Euler und die Königsberger Brücken zu sehen. Die Scheine wurden als Reserve gedruckt, aber nie ausgegeben und später vernichtet.",
    "sources": [
      {
        "name": "Schweizerische Nationalbank (Archiv)",
        "url": "https://web.archive.org/web/20210423025734/https://www.snb.ch/de/iabout/cash/history/id/cash_history_serie7"
      }
    ]
  },
  "iso:CA": {
    "lead": "Kanadas erste Hochformat-Banknote erinnert an Viola Desmond.",
    "body": "Die Unternehmerin weigerte sich 1946 in einem Kino in Nova Scotia, einen Weißen vorbehaltenen Sitzplatz zu verlassen. Sie wurde festgenommen und zu einer Geldstrafe verurteilt. Ihr Fall wurde zu einem Bezugspunkt im Kampf gegen rassistische Diskriminierung. 2018 erschien Desmond als erste Kanadierin auf einer regulär umlaufenden Note der Bank of Canada. Die Rückseite zeigt das Canadian Museum for Human Rights in Winnipeg.",
    "sources": [
      {
        "name": "Bank of Canada Museum",
        "url": "https://www.bankofcanadamuseum.ca/explore/exhibitions/past-exhibitions/a-noteworthy-woman/"
      },
      {
        "name": "Bank of Canada",
        "url": "https://www.bankofcanada.ca/banknotes/vertical-10-note-security-features/vertical-10-note-design-elements/"
      }
    ]
  },
  "iso:AU": {
    "lead": "Eine Gedenknote aus Kunststoff war 1988 Australiens erster Praxistest für Polymergeld.",
    "body": "Nachdem Fälschungen der neuen Dezimalbanknoten aufgetaucht waren, suchte die Zentralbank mit dem Forschungsinstitut CSIRO nach einem sichereren Material. Die versuchsweise ausgegebene Foliennote zeigte unter anderem ein Bild von James Cook, das sich beim Kippen veränderte. Auf der anderen Seite erschienen Motive aus der Kunst der Aboriginal Peoples. Zwischen 1992 und 1996 führte Australien als erstes Land eine vollständige Banknotenserie auf Polymerbasis ein.",
    "sources": [
      {
        "name": "Reserve Bank of Australia Museum",
        "url": "https://museum.rba.gov.au/exhibitions/pocket-guides/the-reinvention-of-banknotes/the-reinvention-of-banknotes.html"
      }
    ]
  },
  "iso:JP": {
    "lead": "Japans erste Zentralbanknote war gegen Silbermünzen einlösbar.",
    "body": "Japan führte 1871 den Yen ein. Die Bank of Japan nahm 1882 ihre Arbeit auf, gab ihre erste eigene Note aber erst im Mai 1885 aus. Nach der abgebildeten Gottheit Daikokuten hieß der Schein im Volksmund „Daikoku-satsu“. Ältere Noten der Regierung und der sogenannten Nationalbanken blieben zunächst parallel im Umlauf. Erst Ende 1899 verloren sie ihre Gültigkeit.",
    "sources": [
      {
        "name": "Currency Museum der Bank of Japan",
        "url": "https://www.imes.boj.or.jp/cm/english/history/content/index.html#HistoryModern"
      }
    ]
  },
  "iso:TH": {
    "lead": "Siams erstes Papiergeld trug eine rote Königskrone und ein rotes Chakra.",
    "body": "Als der Handel wuchs, kam die Herstellung der traditionellen Pot-Duang-Münzen nicht mehr hinterher. König Mongkut ließ 1853 das „Mai“ ausgeben. Die Stempel sollten es vor Fälschungen schützen, doch die Bevölkerung blieb beim vertrauten Münzgeld. Erst im September 1902 nahm eine staatliche Abteilung unter König Chulalongkorn die Ausgabe moderner Banknoten auf. Diese erste Serie wurde in England gedruckt – und zwar nur auf einer Seite.",
    "sources": [
      {
        "name": "Bank of Thailand: Geschichte",
        "url": "https://www.bot.or.th/en/our-roles/banknotes/History-and-Series-of-Banknote-And-Commemorative/banknote-evolution.html"
      },
      {
        "name": "Bank of Thailand: Erste Serie",
        "url": "https://www.bot.or.th/en/our-roles/banknotes/History-and-Series-of-Banknote-And-Commemorative/banknotes-series/banknote-series1.html"
      }
    ]
  },
  "iso:IN": {
    "lead": "Nach Indiens Unabhängigkeit ersetzte ein Löwenkapitell das Porträt des britischen Königs.",
    "body": "Die Reserve Bank of India nutzte zunächst weiter das alte Design. Für die neue Gestaltung war ein Gandhi-Porträt im Gespräch, die Wahl fiel aber auf das Kapitell der Ashoka-Säule von Sarnath. 1949 brachte die Regierung ihren ersten neu gestalteten Ein-Rupien-Schein heraus. Als 1987 schließlich eine Note mit Gandhis Porträt erschien, blieb das Löwenkapitell darin als Wasserzeichen erhalten.",
    "sources": [
      {
        "name": "Reserve Bank of India Museum",
        "url": "https://www.rbi.org.in/Scripts/pm_republicindia.aspx"
      },
      {
        "name": "Reserve Bank of India: Fragen zum Bargeld",
        "url": "https://www.rbi.org.in/Scripts/FAQView.aspx?Id=136"
      }
    ]
  },
  "iso:MX": {
    "lead": "Eine Lieferung mexikanischer Banknoten war 1914 wie eine Büchersendung verpackt.",
    "body": "Die Regierung Victoriano Huertas hatte Banken Zwangskredite auferlegt, und die Institute brauchten dringend neue Scheine. Die American Bank Note Company druckte sie Tag und Nacht. Nach der vom Banco de México veröffentlichten Geschichte brachten zwei Mitarbeiter die Kisten nach Mobile in Alabama; ein Schiff unter norwegischer Flagge fuhr sie nach Veracruz. Dort prüfte der mexikanische Zoll nach einer stürmischen Überfahrt die Kisten und wog die Pakete.",
    "sources": [
      {
        "name": "Banco de México: Geschichte der Banknotendruckerei",
        "url": "https://www.banxico.org.mx/elib/hbm/11/1.html#_ftnref8"
      }
    ]
  },
  "iso:SE": {
    "lead": "In Schweden war ein Stück Papier irgendwann praktischer als das schwere Kupfergeld.",
    "body": "1661 gab die Stockholms Banco von Johan Palmstruch nach Darstellung der Riksbank die ersten eigentlichen Banknoten Europas aus. Die Scheine waren nicht an eine bestimmte Einlage gebunden, konnten aber zunächst in Münzen eingelöst werden. Das machte sie beliebt. Als die Bank zu viele Scheine ausgab, fiel ihr Wert und die Münzbestände reichten nicht mehr. Der Reichsrat ordnete 1664 an, die Scheine einzuziehen.",
    "sources": [
      {
        "name": "Sveriges Riksbank",
        "url": "https://www.riksbank.se/en-gb/about-the-riksbank/history/historical-timeline/1600-1699/first-banknotes-in-europe/"
      }
    ]
  },
  "iso:PL": {
    "lead": "Polens frühes Papiergeld entstand 1794 mitten im Kościuszko-Aufstand.",
    "body": "Die Aufständischen gaben in Warschau Schatzscheine aus, um den Aufstand zu finanzieren. Als Münzmetall knapp war, sollte Papiergeld die fehlenden Mittel ersetzen. Der Versuch war kurzlebig; für die polnische Geldgeschichte sind die Scheine gerade als Zeugnis dieses politischen Umbruchs interessant.",
    "sources": [
      {
        "name": "Nationalmuseum Krakau: Papiergeldgeschichte",
        "url": "https://mnk.pl/wystawy/rewolucja-postep-imperializm-pieniadz-papierowy-xix-wieku/"
      }
    ]
  },
  "iso:TR": {
    "lead": "Die erste Banknotenserie der türkischen Republik erschien noch in osmanischer Schrift.",
    "body": "In den ersten Jahren der Republik blieben Scheine aus dem Osmanischen Reich in Umlauf. Die erste eigene Serie erschien im Dezember 1927 und war bei De La Rue in England gedruckt worden. Sie entstand vor der Alphabetreform: Der Haupttext stand noch in osmanischer Schrift, die Wertangaben auf Französisch. Die ab 1937 von der türkischen Zentralbank ausgegebene zweite Serie trug lateinische Schrift.",
    "sources": [
      {
        "name": "Türkische Zentralbank: Virtuelles Museum",
        "url": "https://sanalmuze.tcmb.gov.tr/wps/wcm/connect/sanalmuze/en/main+menu/Banknote+Series/Series/"
      }
    ]
  },
  "iso:CN": {
    "lead": "Ein Geldschein der Ming-Dynastie machte seinen Wert mit gezeichneten Münzschnüren sichtbar.",
    "body": "Die Ming-Regierung begann 1375 mit der Ausgabe ihres Papiergelds. Auf einem erhaltenen Schein stehen die abgebildeten Schnüre für tausend Kupfermünzen. Das große Blatt wurde aus Papier aus Maulbeerbaumrinde hergestellt. Solche Scheine sollten neben Münzen umlaufen, verloren aber an Wert, als die Regierung sie in großen Mengen ausgab.",
    "sources": [
      {
        "name": "Bank of Canada Museum: Ming-Geldschein",
        "url": "https://www.bankofcanadamuseum.ca/collection/artefact/view/1963.0048.00039.000"
      },
      {
        "name": "Bank of Canada Museum: Geldmaterialien",
        "url": "https://www.bankofcanadamuseum.ca/explore/exhibitions/past-exhibitions/in-the-money/"
      }
    ]
  },
  "iso:ZA": {
    "lead": "Ein Preisunterschied beim Gold trug zur Gründung der südafrikanischen Zentralbank bei.",
    "body": "Zuvor konnten Kunden die Banknoten der Geschäftsbanken in Gold einlösen. Nach dem Ersten Weltkrieg war dieses Gold in London mehr wert als in Südafrika. Wer es verschiffte, machte Gewinn; für die Banken wurde der Rückkauf teuer. Auf eine Goldkonferenz 1919 folgte die Gründung der South African Reserve Bank. Im April 1922 brachte sie ihre ersten eigenen Banknoten in Umlauf.",
    "sources": [
      {
        "name": "South African Reserve Bank",
        "url": "https://www.resbank.co.za/en/home/about-us/history"
      }
    ]
  },
  "iso:AR": {
    "lead": "Der argentinische Evita-Schein griff eine Idee auf, die etwa sechzig Jahre zuvor entstanden war.",
    "body": "Nach dem Tod von Eva Perón 1952 hatte die staatliche Münzstätte mit der Arbeit an einem Schein begonnen. 2012 griff sie für eine Gedenkausgabe auf das Porträt des italienischen Künstlers Renato Garrasi zurück. Es war der erste argentinische Geldschein mit einer Frau als Hauptmotiv. Auf der Rückseite erinnern ein Ausschnitt des römischen Friedensaltars Ara Pacis und ein Text an Evitas Einsatz für das Frauenwahlrecht.",
    "sources": [
      {
        "name": "Banco Central de la República Argentina",
        "url": "https://www.bcra.gob.ar/billete-de-100-60-aniversario-del-fallecimiento-de-la-sra-maria-eva-duarte-de-peron-2/"
      }
    ]
  },
  "iso:NZ": {
    "lead": "Neuseeland übte den Wechsel zu Dollar und Cent mit eigens gedruckten Spielscheinen.",
    "body": "Vor dem „DC Day“ am 10. Juli 1967 mussten sich viele Menschen an die neue Rechnung in Dollar und Cent statt Pfund, Schilling und Pence gewöhnen. Die Zeichentrickfigur „Mr Dollar“ begleitete die Kampagne mit einem Radio- und Fernsehjingle; Unterrichtsmaterial half bei der Umstellung. Die ersten echten Scheine waren bereits im Oktober 1966 aus England eingetroffen.",
    "sources": [
      {
        "name": "Reserve Bank of New Zealand: Online-Museum",
        "url": "https://www.rbnz.govt.nz/museum/currency-exhibitions/preparing-new-zealand-for-decimal-currency"
      }
    ]
  },
  "iso:AT": {
    "lead": "1925 wurde der Schilling zum sichtbaren Neubeginn nach der österreichischen Hyperinflation.",
    "body": "Der erste Schilling entsprach 10.000 alten Kronen. Die neue Währung galt ab dem 1. März; Ende März kam die erste Schilling-Banknote in Verkehr. Nur vier Tage vorher hatte die Nationalbank ihr neues Hauptgebäude in Wien eröffnet. In der Monarchie war es als Nebengebäude für die Banknotendruckerei geplant worden. Nun beherbergte es sowohl die Druckerei als auch die Büros der jungen Republik.",
    "sources": [
      {
        "name": "Oesterreichische Nationalbank",
        "url": "https://www.oenb.at/news-und-events/presse/presseaussendungen/2025/20250228.html"
      }
    ]
  },
  "iso:FR": {
    "lead": "Auf einem der letzten Franc-Scheine begegnet man dem kleinen Prinzen.",
    "body": "Die Banknote mit dem Schriftsteller und Piloten Antoine de Saint-Exupéry kam 1993 in Umlauf. Vorn begleiten zwei seiner Flugrouten und die Zeichnung der Boa mit dem verschluckten Elefanten sein Porträt. Hinten sieht man sein Flugzeug in der Wüste und den kleinen Prinzen auf seinem Planeten. Laut dem Pariser Geldmuseum Citéco war es der erste Schein, den die Banque de France direkt am Computer entwarf.",
    "sources": [
      {
        "name": "Citéco: Objekteintrag",
        "url": "https://www.citeco.fr/collection/50-francs-antoine-de-saint-exupery"
      }
    ]
  }
};
const aliases: Readonly<Record<string, string | undefined>> = {
  'text:deutsche demokratische republik': 'text:ddr',
  'text:eurozone': 'text:euroraum', 'text:euro-raum': 'text:euroraum', 'text:euro area': 'text:euroraum',
};
export function countryStory(areaId: string) { return stories[aliases[areaId] ?? areaId]; }
