# Banknotenalbum mit Supabase

Privates Sammelalbum, statisch auf GitHub Pages. Supabase speichert Serien, Scheine und komprimierte Fotos sowie die Zugriffsfreigabe. Es gibt keinen eigenen Server und keine weiteren Dienste. Für den Zugriff sind Internet und ein freigegebenes Supabase-Konto nötig. Die Anmeldung bleibt nur bis zum Neuladen im Arbeitsspeicher; rufst du die Seite neu auf, meldest du dich erneut an. Die GitHub-Pages-Seite selbst ist öffentlich, die Sammlung nicht.

## Vor dem Umstieg: Daten sichern

Wenn die bisherige App schon Scheine enthält, **exportiere das JSON-Backup zuerst in genau der bisherigen Browser- oder App-Installation**, in der die Sammlung sichtbar ist. Wiederhole das für getrennte Bestände. Alte Daten werden weder automatisch übernommen noch gelöscht. Der neue Import **ersetzt** die Zielsammlung, er führt Backups nicht zusammen. Heb die Datei auf, bis du Einträge und beide Fotoseiten stichprobenartig geprüft hast. Lege keine Backups ins Git-Repository.

## Einrichtung in Supabase (`banknotenalbum`)

1. Öffne **SQL Editor → New query** und führe `supabase/schema.sql` vollständig aus. Das Skript verwendet eigene `banknote_…`-Tabellen und richtet Row Level Security sowie explizite Rechte ein. Falls du bereits Tabellen mit genau diesen Namen und anderem Schema hast, kläre den Konflikt zuerst. Die Data API muss aktiviert sein und `public` exponieren (Voreinstellung).
2. Unter **Authentication → Users → Add user → Create new user** legst du ein Konto mit E-Mail-Adresse und starkem Passwort an; aktiviere **Auto Confirm User**. Alternativ verwende ein bestehendes, bereits bestätigtes Auth-Konto. E-Mail/Passwort muss als Anmeldemethode aktiv sein. Ist das Projekt nur für das Album, deaktiviere öffentliche Neuregistrierung und anonyme Anmeldung unter **Authentication → Sign In / Providers**. Ändere diese projektweiten Einstellungen nicht ungeprüft, wenn noch andere Apps dasselbe Supabase-Projekt nutzen.
3. Kopiere aus **Authentication → Users** die **User UID** dieses Kontos. Führe mit der echten UUID statt des Platzhalters diese zweite Abfrage aus:

   ```sql
   insert into public.banknote_members (owner_id)
   values ('DEINE-AUTH-USER-UUID')
   on conflict do nothing;
   ```

   Nur Konten in `banknote_members` können ein Album nutzen. Fügst du später weitere Auth-Konten hinzu, hat jedes sein eigenes Album; es gibt keine Freigabe zwischen Konten. Entferne eine Mitgliederzeile nicht zum vorübergehenden Sperren: Die zugehörigen Albumzeilen würden mitgelöscht.
4. Kopiere im **Connect**-Dialog die Projekt-URL (`https://…supabase.co`) und unter **Settings → API Keys** den **Publishable Key** (`sb_publishable_…`). Gib niemals `service_role`, `sb_secret_…`, das Datenbankpasswort oder Benutzerpasswörter in Vite, GitHub oder Chat ein. Nur die beiden öffentlichen Werte gehören in die Web-App.

## Dateien einspielen und veröffentlichen

Du kannst die Datei-Änderungen mit dem separaten Updater einspielen. Lege ihn **in den Repository-Ordner neben `package.json`**. Sichere eigene Änderungen vorher per Commit oder Kopie.

```bash
node banknotenalbum-supabase-update.mjs
node banknotenalbum-supabase-update.mjs --apply
npm install
npm test
```

Der erste Aufruf zeigt nur den Plan. Der zweite aktualisiert ausschließlich die gelisteten Dateien, entfernt die alten Worker-Quellen und legt `supabase/schema.sql` an. Er macht keine Netzwerkaufrufe und keine Git-Operationen. Committe die geänderte `package-lock.json`, nicht den Updater. Die verwendete Node-Version ist 24.

Für GitHub Pages legst du im Repository unter **Settings → Secrets and variables → Actions → Variables** zwei Repository-Variablen an:

- `VITE_SUPABASE_URL`: die Supabase-Projekt-URL
- `VITE_SUPABASE_PUBLISHABLE_KEY`: den Publishable Key

Unter **Settings → Pages → Source** bleibt **GitHub Actions** eingestellt. Pushe deine Änderungen nach `main`. Der mitgelieferte Workflow prüft, baut und veröffentlicht die App. Für `npm run dev` kannst du `.env.example` als `.env.local` kopieren und dort die zwei öffentlichen Werte eintragen. Beides ist für den lokalen Entwicklungsserver; GitHub Actions liest stattdessen die Repository-Variablen.

Wenn nach dem ersten Deploy noch die alte Oberfläche erscheint: dieselbe Adresse online aufrufen, kurz warten, dann alle Fenster der alten App schließen und erneut öffnen. `public/sw.js` dient nur dazu, frühere App-Installationen vom alten Worker zu lösen; die neue App registriert keinen. **Keine Website-Daten löschen, bevor du alte Sammlungen exportiert hast.**

## Sammlung übernehmen und testen

1. Melde dich in der neuen App an. Kontrolliere, dass das Zielalbum leer ist oder sichere es, bevor du es ersetzen willst.
2. Wähle **Backup → JSON-Datei wählen**. Prüfe Serien-, Schein- und Fotozahl. Erst **Sammlung ersetzen** überträgt und ersetzt die Daten. Das Backup-Format Version 1 bleibt kompatibel, bis 128 MiB; bei großen Alben muss auch genug freier Supabase-Speicher für die Zwischenablage des Imports da sein.
3. Erstelle einen Schein mit beiden Fotoseiten. Öffne die App in einem anderen Browser oder am Handy, melde dich mit demselben Konto an und prüfe den Eintrag. Andere Geräte sehen Änderungen beim Öffnen oder über **Album aktualisieren**, nicht per Live-Synchronisierung. Ein abgemeldeter Besucher sieht nur die Anmeldemaske. Ein nicht freigegebenes Auth-Konto erhält keinen Zugriff.
4. **Zeitmaschine:** Trage zwei Scheine mit unterschiedlichen Druckjahren und mindestens einem gemeinsamen fotografierten Seitentyp ein. Filtere nach Jahrzehnten, wähle beide im Zeitstrahl und öffne **Zum Vergleich**. Beide Fotos stehen nebeneinander; ein fehlendes Bild oder Druckjahr wird ausdrücklich angezeigt.

Die Bilder werden vor dem Upload auf bis zu 1.000 px und WebP komprimiert, dann als Binärdaten in Supabase Postgres gespeichert. Dadurch werden Schein und Fotos gemeinsam geschrieben und es sind kein Bucket und keine öffentlichen Fotolinks nötig. Für Sammlungen mit vielen Bildern: Der Free-Tarif hat derzeit 500 MB Datenbankgröße je Projekt und 5 GB Egress. Supabase kann ein ungenutztes Free-Projekt pausieren; der Free-Tarif enthält keine automatischen Backups. Nutze bei Bedarf den JSON-Export und beobachte die Auslastung unter **Usage**.

## Serienarchiv

Bei einer Erstinstallation nach `supabase/schema.sql` auch `supabase/serienarchiv.sql`
im SQL Editor ausführen. Bei einer bestehenden Supabase-Installation genügt
für dieses Update **nur** `supabase/serienarchiv.sql`. Es legt zusätzliche Felder
und Schreibroutinen an und ersetzt keine bestehenden Sammelziele, Scheine oder Fotos.

- **Meine Sammlung → Serie bearbeiten** ändert die persönliche Zielliste. Sie bestimmt
  Fortschritt und Fehlplätze, niemals den Bestand. Bekannte Kataloglisten sind getrennt
  archiviert. Bei eigenen Ausgaben kann eine getrennte Referenz hinterlegt werden.
- Fehlt eine Katalogzuordnung, sichert das Archiv beim nächsten Schreibvorgang die
  älteste noch verfügbare nichtleere Zielliste. Das ist kein historischer Nachweis.
- JSON-Backups im neuen Format (Version 2) enthalten auch Serienarchive. Das Update
  importiert weiter Backups der Version 1. Alte App-Versionen lesen keine V2-Dateien.
## Feedback

Führe `supabase/banknoten-feedback.sql` im SQL Editor deines Supabase-Projekts aus.
Danach können freigeschaltete Nutzer unter **Mehr → Feedback** Nachrichten speichern.
Lies und verwalte die Eingänge im **Table Editor → banknote_feedback**. Es werden keine
E-Mails versandt. Feedback ist von der Sammlung getrennt und nicht Teil des Album-Backups.

## Sammlungswerkstatt

Vor dem ersten Deployment dieses Updates einmal `supabase/sammlungswerkstatt.sql` im SQL Editor ausführen. Die Migration setzt `schema.sql`, `serienarchiv.sql` und `serienzuordnung.sql` voraus. Vor dem Update ein JSON-Backup sichern. Es sind keine neuen Pakete nötig.

- **Meine Sammlung → Suchen & verwalten:** kombinierbare Filter, gespeicherte Ansichten, Favoriten, Sammlerdetails, Mehrfachauswahl und Papierkorb. Sammelzuordnung funktioniert für dieselbe Währung und dasselbe Ausgabegebiet. Dubletten bedeuten mehrere Exemplare desselben Nennwerts in derselben Serie. Fotos werden für Filter nicht heruntergeladen.
- **Rückgängig** nimmt den letzten protokollierten Datenänderungsschritt an Scheinen zurück, auch Verschieben. Fotos, Serienanlage, Neuanlage und endgültiges Löschen werden dadurch nicht rückgängig gemacht. Der Papierkorb bewahrt die Fotos bis zum endgültigen Löschen. Serien mit Scheinen im Papierkorb können erst nach deren Bereinigung gelöscht werden.
- **Mehrfachauswahl → CSV** exportiert die ausgewählten Tabellenfelder ohne Fotos, Seriennummern, Herkunft, Verleih- oder Versicherungsnotizen. Es ist kein Backup.
- **JSON-Backup V3** enthält alle Scheine einschließlich Papierkorb und Fotos sowie die neuen Felder. V1 und V2 können weiter importiert werden. Gespeicherte Filter und der letzte Rückgängig-Schritt sind keine Bestandteile der Sicherung. Der Import ersetzt weiterhin das Album.
- **Zeitmaschine → Ausgabe-Zeitleiste:** belegte Erstausgaben und Gültigkeit, zunächst DM BBK3 und Euro. Nicht mit dem Druckjahr deines Exemplars verwechseln.

## Mehrbenutzerbetrieb

Für öffentliche Registrierung, Brevo-SMTP und Administration siehe [Usermanagement-Setup.md](Usermanagement-Setup.md). Die Registrierung erst nach den dortigen Tests öffnen.

## Konto, Offline-Kopie und Sicherungen

Die Anzeige ist fest auf Darkmode eingestellt. Die Gerätekopie ist freiwillig: **Konto → Auf diesem Gerät**. **Mehr → Backup & Export** bietet JSON, verschlüsseltes Backup, CSV und die Druckvorschau. Ein neuer Import ergänzt den Bestand nur. Setup und Freigabetests: [Album-Werkzeuge-Setup.md](Album-Werkzeuge-Setup.md).
