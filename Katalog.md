# Weltkatalog für das Banknotenalbum

Voraussetzung: Das Banknotenalbum läuft bereits mit dem Supabase-Update. Lege `banknotenalbum-katalog-update.mjs` neben `package.json`. Führe zuerst `node banknotenalbum-katalog-update.mjs` aus, um die Änderungen zu sehen. Danach schreibt `node banknotenalbum-katalog-update.mjs --apply` nur die aufgeführten Dateien. `npm test` und `npm run build` prüfen das Projekt; veröffentliche die Änderungen wie bisher über GitHub. Du brauchst keine neue SQL-Abfrage, keine weitere Anmeldung und keine zusätzlichen Pakete. Das Update-Skript muss nicht ins Repository.

## Katalog und Sammlung

- Der Tab **Weltkatalog** enthält Referenzdaten, keine eigenen Scheine. Die JSON-Datei wird beim Bauen in die App übernommen. Es gibt keine externe Daten-API und keine automatischen Downloads beim Öffnen des Katalogs.
- Suche z. B. `Hong Kong HSBC 2018` oder `Japan Serie F`. Du kannst zusätzlich nach Nennwert, Land, Kontinent und Art filtern. Ein Klick auf einen Nennwert füllt das Scheinformular aus. Erst **Schein speichern** schreibt dein Exemplar.
- **Als Sammelziel übernehmen** legt nur die Serie mit Soll-Nennwerten an. Ohne Exemplar bleiben alle Slots **Fehlt**. Eine Serie, die du schon ohne Soll-Nennwerte hast, bietet **Soll-Nennwerte vorschlagen**; du bestätigst im Editor. Geänderte Soll-Nennwerte werden nicht automatisch überschrieben. Alte Euro-Vorlagen unter „Deutschland“ werden als dieselbe Serie erkannt.
- Die Anzeige „Katalogwerte eingetragen“ zählt eindeutige Nennwerte in der passenden persönlichen Serie, nicht Exemplare oder Varianten. Eigene Serien mit anderen Bezeichnungen bleiben unverändert. Backup und Speicherung deiner Exemplare laufen weiter wie zuvor.

## Daten pflegen

`src/data/banknote-catalog.json` ist eine kuratierte, nicht vollständige Auswahl. Eine Zeile beschreibt eine Serie, Unterserie, Einzelausgabe oder ausdrücklich eine Übersicht über mehrere Ausgaben. Der Katalog enthält keine Bilder und beansprucht keine Aussage über heutige Gültigkeit, Marktpreis, Echtheit oder die Anzahl aller Druckvarianten. Bei gemeinsamem Bargeld (z. B. Euro) fungieren Ländernamen zusätzlich als Suchbegriffe; die Noten werden nicht künstlich für jedes Land dupliziert.

Pro Zeile: stabile `id`, `country`, `currency`, optional befüllter Währungscode `code`, `region`, Name `name`, Kategorie `kind`, sortierte Dezimalstrings `expected`, HTTPS-Quelle `source` und optional `aliases`. `partial` steht für belegte Teile einer Ausgabe, `overview` für eine Zusammenstellung ohne exakte Serienzuordnung. Die Referenzquelle verweist auf den Emittenten, eine Zentralbank, ein Archiv oder deren Veröffentlichungen; vereinzelt führt sie zur institutionellen Übersicht. Katalog- und Sammlungsdaten sind getrennt: Korrigierte Katalogdaten ändern keine privaten Soll-Nennwerte.
