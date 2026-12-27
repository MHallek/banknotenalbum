# Sammlungsatlas und neues Layout

Dieses Update setzt Supabase, den Weltkatalog und das Foto-Update voraus. Es ändert nur App-Dateien. Die Datenbank, Fotos, Anmeldung und das Backup-Format bleiben unverändert.

1. `banknotenalbum-atlas-update.mjs` neben `package.json` legen und ein Terminal in diesem Ordner öffnen.
2. `node banknotenalbum-atlas-update.mjs` zeigt eine Vorschau. `node banknotenalbum-atlas-update.mjs --apply` schreibt die Änderungen, wenn der bisherige Dateistand passt.
3. `npm test` und `npm run build` ausführen und wie gewohnt nach `main` pushen. Keine neue SQL-Abfrage und keine zusätzlichen npm-Abhängigkeiten nötig.

## Karte

- Die Karte und ihre Gebietsliste zählen nur gespeicherte Exemplare. Serien-Sollwerte, Katalogeinträge, Erwerbsort und Herkunftsnotizen zählen nicht.
- Exakte deutsche und englische Ländernamen und überprüfte Aliase werden auf eine Kartenidentität zusammengeführt. Die App schreibt keine Länderzuordnungen zurück. Nicht zugeordnete Einträge und gemeinsame/historische Ausgabegebiete ohne passende Kartendarstellung bleiben in der Liste erreichbar.
- Länderumrisse und Positionen sind Bestandteil des Builds. Keine Kartenkacheln, externen Schriftarten, Karten-API, Geo-Abfragen oder neue Anmeldung.
- Bedienung: Karte und Gebietsliste sind synchron; in der Karte kann man mit Plus/Minus zoomen und mit den Pfeiltasten oder per Ziehen verschieben. Über den Globus oder die Taste 0 geht es zurück zur Weltansicht. Auf dem Handy kann man zwischen Karte und Länderliste umschalten.

## Datengrundlage

Made with [Natural Earth](https://www.naturalearthdata.com/). Gemeinfreie Natural-Earth-Ländergrenzen (1:110 Mio., über den Fixture-Datensatz `naturalearth_lowres` von Pyogrio). Für die Anzeige in Equal Earth projiziert und vereinfacht; hinzu kommen Punktpositionen für kleine Gebiete. Die Karte ist eine geografische Orientierung, keine historische oder rechtliche Aussage über Grenzen. [Terms of Use](https://www.naturalearthdata.com/about/terms-of-use/)
