# Banknotenalbum

Ein persönliches Sammelalbum als statische PWA. Kein Konto, keine KI, kein Backend, keine API-Keys, keine externen Dienste zur Laufzeit. Du trägst alles selbst ein; die Sammlung bleibt im Browser.

## Lokal starten

Voraussetzung: **Node.js 24 LTS** mit npm. Aus dem Projektordner ausführen:

```bash
npm install
npm run dev
```

Öffne die angezeigte Adresse. `npm install` erstellt beim ersten Mal die `package-lock.json`; committe sie für reproduzierbare Deployments. Für einen Test des **Offline-Modus** verwende den Produktionsbuild (im Vite-Entwicklungsmodus wird kein Service Worker registriert):

```bash
npm test
npm run build
npm run preview
```

Entwicklungsserver und Vorschau verwenden normalerweise unterschiedliche Ports und damit getrennte Browser-Speicher.

## Ohne laufende Kosten auf GitHub Pages veröffentlichen

1. Erstelle ein **öffentliches** GitHub-Repository, z. B. `banknotenalbum`. Lege darin den **Inhalt dieses Ordners** auf `main` ab, einschließlich `.github/workflows/deploy.yml`. Lade **kein persönliches Backup** ins Repository.
2. Wähle im Repository **Settings → Pages → Build and deployment → Source → GitHub Actions**.
3. Starte unter **Actions** den Workflow manuell, falls der erste Push schon vor der Pages-Einstellung erfolgt ist. Danach wird bei jedem Push auf `main` gebaut und `dist/` veröffentlicht. Die URL steht im erfolgreichen Deploy-Job und unter **Settings → Pages**.
4. Öffne die HTTPS-Adresse, z. B. `https://DEIN-NAME.github.io/banknotenalbum/`. Lass den abschließenden Schrägstrich stehen. `base: './'`, relative PWA-Dateien und `HashRouter` funktionieren unter diesem Repository-Pfad ohne 404-Umschreibung.

GitHub Free unterstützt Pages für öffentliche Repositories; die standardmäßigen GitHub Actions Runner sind dafür kostenlos. Der Workflow braucht keine eigenen Secrets oder API-Keys. Es gelten die üblichen GitHub-Pages-Limits.

## Im Album

- Beim ersten Start leer beginnen oder die drei **Beispielserien** laden. Die Vorlagen legen nur Soll-Slots an, keine angeblich vorhandenen Scheine. Die EZB listet 500 € nur für die erste Euro-Serie. Die DM-Vorlage BBK3 folgt der Deutschen Bundesbank. Die Sortierung der Euro-Beispiele unter Deutschland dient der Navigation im Album.
- **Schein hinzufügen**: Land, Währung/Epoche, Serie und Nennwert genügen. Gibt es die Serie noch nicht, wird sie ohne Soll-Nominale angelegt. Du kannst Vorder- und Rückseite per Datei oder Kamera hinzufügen. Nicht jeder Browser unterstützt jedes Format; bei Bedarf JPG oder PNG wählen.
- **Neue Serie** oder **Serie bearbeiten**: Soll-Nominale z. B. `5; 10; 20` oder `5, 10, 20` eingeben. Dezimalwerte wie `0,5` sind möglich. Keine Tausendertrennzeichen eingeben. Leere Soll-Listen sind erlaubt. Ein Klick auf **Fehlt** füllt die vier Pflichtfelder vor. Einträge außerhalb des Solls bleiben sichtbar.
- **Länder A–Z** und Suche lassen sich kombinieren. Die Suche ist unabhängig von Groß-/Kleinschreibung und Akzenten, und durchsucht u. a. Land, Währung, Serie, Druckjahr, Seriennummer und beide Motive. Bei aktiver Suche werden fehlende Slots ausgeblendet.
- **Statistik**: Jedes Soll-Nominal zählt je Serie höchstens einmal. Exemplare und manuelle EUR-Werte zählen einzeln. Gesamtfortschritt ist die Summe belegter Slots geteilt durch die Summe definierter Slots, nicht der Mittelwert von Prozenten. Ohne Soll-Liste wird keine Prozentzahl angezeigt.

## Backup und Offline-Nutzung

Öffne die App einmal online und warte auf **Offline bereit**. Danach kannst du sie offline neu öffnen und deine Sammlung bearbeiten. Installiere sie bei Bedarf über **App installieren** oder auf dem iPhone in Safari über **Teilen → Zum Home-Bildschirm**. Einige Browser behandeln die installierte App getrennt: Exportiere im bisherigen Browser und importiere bei Bedarf in der installierten App.

**Backup → JSON herunterladen** exportiert den vollständigen Stand inkl. komprimierter Bilder. Auf einem anderen Gerät wählst du dieselbe Datei unter **Backup importieren**. Der Import prüft Version, IDs, Serienzuordnung und Fotos und zeigt eine Vorschau. Erst nach **Sammlung ersetzen** wird das lokale Album in einer Transaktion ersetzt. Es gibt keine Zusammenführung und keine Synchronisation. Die Datei ist unverschlüsselt; Export und Import sind auf 128 MiB JSON begrenzt.

Wenn du Website-Daten löschst, Browser/Profil wechselst, die Hosting-Adresse änderst oder der Browser Speicher freigibt, können die lokalen Daten fehlen. Lege regelmäßig ein Backup außerhalb des Browsers ab.

## Aufbau und Datenmodell

```text
.github/workflows/deploy.yml    Build und Veröffentlichung
package.json / vite.config.ts   React, TypeScript, Tailwind und Vite
public/                        Manifest und lokale PWA-Icons
scripts/                       Service Worker aus dem fertigen Build erzeugen
src/
  components/                  Album, Länder-A–Z, Eingabe, Serien, Statistik, Backup
  lib/model.ts                 Datenformen, Suche und Statistik
  lib/db.ts                    Dexie-Schema, Abfragen und Transaktionen
  lib/images.ts / backup.ts    WebP-Komprimierung und JSON-Format
  starter-data.json            Optionale Vorlagen, beim Build mitgeliefert
  App.tsx / main.tsx            Hash-Navigation und Einstieg
  styles.css                   Tailwind plus Styles für Album und Formulare
tests/album.test.mjs            Tests für Datenlogik und Backup
```

| IndexedDB-Tabelle | Schlüssel / Index | Inhalt |
| --- | --- | --- |
| `series` | `id`, `&key` | Land, Währung/Epoche, Serienname, Soll-Nominale; eindeutiger normalisierter Schlüssel aus Land/Währung/Serie |
| `notes` | `id`, `seriesId` | Je ein physisches Exemplar mit Nennwert, optionalen Angaben und EUR-Wert in ganzen Cent |
| `photos` | `noteId` | WebP-Blobs für Vorder- und Rückseite, max. 1.000 px längste Kante |
| `settings` | `key` | Marker für den ersten Start |

Land und Währung werden aus der Serie abgeleitet. Nennwerte werden als normalisierte Dezimalstrings gespeichert. Das Album verwendet `series.expected` und die erfassten Exemplare, statt Platzhalter in die Datenbank zu schreiben. Der separate Service Worker speichert nur öffentliche Build-Dateien (keine Banknoten oder Backups). Bei einem Update übernimmt er die neue Version, wenn alle alten App-Fenster geschlossen sind.

### Kurzer Browser-Check nach dem Build

1. Beispielserien laden und einen „Fehlt“-Slot öffnen. Die vier Pflichtfelder müssen ausgefüllt sein. Optional zwei eigene Fotos, eine Seriennummer und `12,50` als EUR-Wert eintragen, dann speichern.
2. Per Seriennummer suchen; anschließend in der Statistik prüfen, dass der neue Schein genau einen Soll-Slot belegt. Ein zweites Exemplar derselben Serie und desselben Nennwerts erhöht den Bestand, aber nicht den Fortschritt.
3. JSON exportieren und in einem frischen Browserprofil importieren. Fotos, Suche und Zahlen prüfen; ein ungültiges Backup muss den alten Stand unverändert lassen.
4. Auf **Offline bereit** warten, den Browser vom Netz trennen und die App bzw. eine Hash-Route wie `/#/statistik` neu öffnen. Offline einen Eintrag ändern und erneut laden. Für diesen Check normal neu laden, nicht mit erzwungenem Neuladen ohne Service Worker.
