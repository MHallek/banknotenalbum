# Banknotenalbum: Mehrbenutzerbetrieb, Supabase und Brevo

## 1. Konzept und Zugriff

Das Frontend bleibt statisch auf GitHub Pages. Supabase verwaltet Konten, Sessions und Daten; Brevo transportiert nur Supabase-Auth-E-Mails. Deine vorhandene Sammlung wird nicht kopiert, und ihre `owner_id` bleibt unverändert. Das Projekt muss für das Banknotenalbum reserviert sein: Anbieter-, SMTP- und Registrierungseinstellungen sind projektweit.

| Zugriff | Nicht angemeldet | Nutzer | Admin mit TOTP |
|---|---|---|---|
| Registrierung, Bestätigung, Reset | Ja | Ja | Ja |
| Eigenes Profil und eigenes Album inkl. Backup | Nein | Lesen und schreiben | Lesen und schreiben |
| Fremde Serien/Scheine/Fotos | Nein | Nein | Nur lesen |
| Fremde gespeicherte Filter, Import und Rückgängig | Nein | Nein | Nein |
| Nutzerliste, Präsenz, Admin-Protokoll | Nein | Nein | Ja |
| Anzeigename anderer Nutzer ändern, E-Mail vorschlagen, Reset anfordern, einladen, sperren, freigeben, löschen | Nein | Nein | Ja; andere Admins sind geschützt |
| Eigenes Konto endgültig löschen | Nein | Ja, frische Passwortanmeldung + Bestätigung | Nein |
| Rollen vergeben oder ändern | Nein | Nein | Nein; nur Betreiber im SQL Editor |

**Routen:** `#/anmelden`, `#/registrieren`, `#/passwort-vergessen`, `#/auth/bestaetigen` sind Kontozugänge, `#/profil` ist das eigene Profil. `#/verwaltung` und `#/verwaltung/sammlung/:id` (mit Unterseiten Karte, Statistik, Zeitmaschine und Backup-Übersicht) werden nur für Admins eingebunden. GitHub Pages sieht den Hash nicht: Bei regulären Nutzern liefert die App die gleiche Nicht-gefunden-Ansicht wie bei einem beliebigen unbekannten Link, die Edge Function antwortet mit HTTP 404. Ein normaler Browser bekommt weder Admin-Daten noch ein Rollenfeld im Profil; öffentlich ausgelieferter Quellcode lässt sich prinzipbedingt einsehen. Ein HTTP-404 *für das statische HTML-Dokument* der Hash-Route ist nicht möglich.

**Datenmodell und Policies:** `auth.users` bleibt bei Supabase Auth und verwaltet Login, E-Mail und Passwort. `public.profiles` hat dieselbe UID, Löschkaskade, Anzeigename, Sprache, Theme, serverseitige Rolle/Aktivstatus, Zeit der letzten Aktivität und einen optionalen, noch nicht bestätigten E-Mail-Vorschlag. `banknote_private.presence` speichert einen Zeitstempel je aktiver Sitzung ohne IP/Browserprofil. `public.banknote_admin_audit` speichert Aktion, Zeitstempel, Betreiber-/Ziel-UID, keine E-Mails, Passwörter oder Links. Die bestehenden `banknote_*`-Tabellen behalten ihre Schlüssel und Löschkaskaden. `banknote_members` bleibt interne Eigentümer-ID und Revision, keine manuelle Freischaltliste mehr.

- Keine direkten Schreibrechte auf Serien, Scheine, Fotos, Importdaten oder den Undo-Speicher. Die bereits vorhandenen Schreib-RPCs ermitteln die UID aus `auth.uid()`. Gespeicherte Ansichten erlauben unter RLS nur eigene Einträge. Feedback bleibt nur schreibbar.
- Eigene Lesezugriffe brauchen bestätigte E-Mail, aktives Konto und eine bestehende Sitzung. Die zusätzlichen Admin-Policies sind ausschließlich `SELECT`; die Bildbytes sind nur über getrennte, eng begrenzte RPCs erreichbar. Für Admin-Zugriff müssen Rolle und ein verifizierter TOTP-Faktor **in der Datenbank** bestehen und der JWT `aal2` enthalten. Manipulierte Signup-Metadaten geben keine Rechte.
- Die Edge Function prüft exakt den Origin, validiert den Bearer-Token über Auth `getUser()` und prüft vor Admin-Aktionen die aktuelle Datenbankrolle und MFA. Privilegierte Änderungen gehen erst nach dieser Prüfung an explizite Aktionen; der Dienstschlüssel wird niemals im Browser benötigt. Listen lesend mit dem JWT des Admins und einer paginierten SQL-RPC: Dort wird vor der Pagination gefiltert und gezählt, statt alle Auth-Konten herunterzuladen. `auth.admin` wird für Einladungen und endgültige Löschung verwendet. Kontosperren sperren **Albumzugriff** in PostgreSQL, auch mit einem noch gültigen JWT; Entsperren erfordert eine neue Anmeldung. Supabase Auth selbst kann bei einem gesperrten Konto weiterhin einen Token ausgeben; dieser öffnet kein Album. Reine Admin-Sammelansicht hat keinen Schreibendpunkt. Die Kontolöschung ist eine separat bestätigte Ausnahme und löscht auch die Sammlung. Soll der Bestand bleiben, sperre statt zu löschen.
- Passwortänderungen bestätigt Supabase: eigenes aktuelles Passwort, oder ein einmaliger Recovery-Link. Admins lösen nur eine Reset-Mail aus; sie sehen und setzen keine fremden Passwörter. Bei fremder E-Mail speichern sie einen Vorschlag. Der Kontoinhaber startet die Änderung und bestätigt die alte und neue Adresse. Das verhindert, dass ein Admin durch Direktüberschreiben der E-Mail oder des Passworts ein fremdes Konto übernehmen kann. Die Backup-Übersicht zeigt den Datenumfang; alte JSON-Dateien werden nicht auf dem Server gespeichert und sind nicht einsehbar.
- Anwesenheit ist eine Näherung: „Aktiv“ heißt Aktivität in den letzten fünf Minuten **und** eine noch gültige Sitzung. Seitenwechsel, App-Interaktionen und erfolgreiche Datenaufrufe lösen gedrosselte Updates aus. Logout entfernt die Sitzung bei Supabase; ein anderes aktives Gerät kann weiterhin als aktiv zählen. Zuletzt online bleibt als Zeitstempel sichtbar, nur im Administrationsbereich. Die App nutzt kurze Zugriffs-Tokens mit SDK-Refresh und speichert die Sitzung standardmäßig tabgebunden. Der Datenbank-Check begrenzt Albumzugriff zusätzlich auf 30 Tage ab Sitzungsbeginn. Das ist eine App-Regel, keine Änderung am globalen Supabase-Free-Sessionlimit.
- HTTPS, JSON/Bearer statt Cookies für Kontovorgänge, keine CORS-Credentials, keine fremden Redirects, keine Link-Token in Server-URLs/Logs, React-Escaping und eine CSP im Produktiv-Build. Kein System bietet vollständigen Schutz gegen XSS. Betreibe das Frontend auf einer vertrauenswürdigen Origin. Wenn Supabase über eine eigene API-Domain statt `*.supabase.co` angebunden ist, passe `connect-src` in `vite.config.ts` entsprechend an. TOTP statt SMS, kein zusätzlicher Dienst. Aktuell sind die Oberfläche deutsch und der Avatar besteht aus Initialen; Theme lässt sich zwischen Standard-Darkmode und hohem Kontrast umschalten.

## 2. In Brevo: einmal einrichten

Du brauchst eine Absenderdomain, für die du DNS-Einträge setzen darfst. Sie muss nicht deine GitHub-Pages-Webadresse sein. Wenn du bereits eine Domain besitzt, kannst du deren Subdomain verwenden. `gmail.com`, `github.io` oder die Domain einer Firma, deren DNS du nicht verwaltest, kannst du dafür nicht verwenden. Ohne vorhandene Domain ist eine eigene Absenderdomain nicht automatisch kostenlos.

1. **Brevo → Settings → Senders, Domains, IPs → Domains → Add a domain.** Wenn du `no-reply@mail.deine-domain.de` verwenden möchtest, füge `mail.deine-domain.de` hinzu.
2. Wähle **Authenticate**. Übernimm im DNS deines Domainanbieters **genau** die von Brevo angezeigten Einträge: Brevo-Code (TXT), DKIM (CNAME oder TXT) und DMARC (TXT). Beim Brevo-Free-Tarif mit gemeinsam genutzter IP ist kein zusätzlicher SPF-/MX-Eintrag für die Domain-Authentifizierung nötig; ändere keinen bestehenden SPF-Eintrag auf Verdacht. Keinen zweiten DMARC-Eintrag für denselben Host anlegen. Warte auf **Authenticated** (DNS kann bis zu 48 Stunden brauchen).
3. **Senders, Domains, IPs → Senders → Add a sender.** Absendername `Banknotenalbum`, Adresse z. B. `no-reply@mail.deine-domain.de`. Falls Brevo nach einem Code fragt, verifiziere den Absender.
4. **Settings → SMTP & API → SMTP → Generate a new SMTP key.** Name z. B. `Supabase-Banknotenalbum`. Zwei Werte brauchst du: **Login** aus dem SMTP-Tab und **SMTP-Key** (beim Erstellen einmal sichtbar). Login ist weder deine eigene E-Mail noch die Absenderadresse. Der Key ist **kein API-Key** und wird nicht in GitHub, einer lokalen Datei im Repository oder einem Chat gespeichert. Wenn du ihn verlierst, neuen generieren und alten widerrufen. Prüfe unter **Transactional → Logs**, ob Transaktionsversand aktiv ist. Falls Brevo „SMTP account not yet activated“ meldet, bitte den Brevo-Support um Freischaltung.
5. Schalte für Auth-Mails möglichst Öffnungs- und insbesondere Klicktracking in den Transaktions-Einstellungen aus. Brevo soll die Auth-Links nicht umschreiben. Setze in Brevo eine angemessene Aufbewahrung für Logs und Mailvorschauen.

Brevo Free: 300 Nachrichten/Tag, projekt-/kontoweit nach Anbieterlimit. Supabase mit Dashboard-Custom-SMTP startet üblicherweise bei 30/Stunde pro Projekt. Das sind zwei getrennte Limits. Die Standard-SMTP-Funktion von Supabase (2/Stunde und nur Team-Adressen) ist für öffentliche Registrierung nicht geeignet.

## 3. In Supabase: Einrichtung in der richtigen Reihenfolge

1. **Vorbereitung:** Privates JSON-Backup aus der bisherigen App exportieren und sicher ablegen. Lege für den Rollout einen Git-Branch an. Wenn möglich, nutze ein Wegwerfprojekt für die SQL- und E-Mail-Tests, nicht deine echte Sammlung. Falls Feedback/Serienzuordnung/Sammlungswerkstatt-SQL bei dir noch nie lief, spiel die jeweiligen bestehenden Migrationen zuerst ein. Die öffentliche Registrierung bleibt bis zum Abschluss der Tests aus.
2. **Authentication → Emails → SMTP Settings → Enable custom SMTP.** Gegebenenfalls unter Authentication Settings nach „SMTP“ suchen. Eintragen und speichern:

   | Supabase-Feld | Wert |
   |---|---|
   | Sender email | deine in Brevo freigegebene Absenderadresse |
   | Sender name | `Banknotenalbum` |
   | Host | `smtp-relay.brevo.com` |
   | Port | `587` (STARTTLS; `465` nur für implizites TLS) |
   | Username | **Login** aus dem Brevo-SMTP-Tab |
   | Password | der **SMTP-Key** aus Brevo, nicht der API-Key |

3. **Authentication → URL Configuration:** Unter **Site URL** die genaue URL der veröffentlichten App eintragen, z. B. `https://DEINNAME.github.io/banknotenalbum/` (mit Unterordner und abschließendem `/`, ohne `#/...`). Dieselbe URL exakt unter **Redirect URLs** ergänzen. Keine Produktions-Wildcards. Für Tests auf einer separaten App-Origin die Site URL, Richtlinie und `BANKNOTE_SITE_URL` des Testprojekts auf diese URL einstellen.
4. **Authentication → Emails → Templates:** Bei diesen vier Vorlagen den jeweiligen Inhalt aus `supabase/mail/` ins HTML-Feld kopieren und den Betreff setzen. Die Vorlagen bleiben in **Supabase**, Brevo leitet sie nur weiter. **Nicht** `{{ .ConfirmationURL }}` aus einer anderen Vorlage hineinmischen: Für den HashRouter wird der einmalige Token-Hash erst nach Klick auf der App-Seite über `verifyOtp` eingelöst.

   | Auth-Vorlage | HTML-Datei | Betreff |
   |---|---|---|
   | Confirm signup | `confirm-signup.html` | Banknotenalbum: Bestätige deine E-Mail-Adresse |
   | Reset password | `reset-password.html` | Banknotenalbum: Setze dein Passwort zurück |
   | Invite user | `invite-user.html` | Deine Einladung zum Banknotenalbum |
   | Change email address | `change-email.html` | Banknotenalbum: Bestätige deine E-Mail-Änderung |

5. **Authentication → Sign In / Providers → Email:** Email-Anbieter aktivieren; **Confirm email**, **Secure email change** (beide Adressen), **Require current password when updating** aktivieren. Die separate Option **Secure password change** zur zusätzlichen E-Mail-Nonce ist nicht Bestandteil dieses Flows und soll nicht statt der Option „Require current password“ eingeschaltet werden. Mindestlänge **12** und Klein-/Großbuchstaben, Ziffern und Sonderzeichen auf dem Server einstellen. Link-/OTP-Ablauf höchstens 3600 Sekunden und E-Mail-Wartezeit z. B. 60 Sekunden. Anonyme Anmeldung ausschalten. Schalte für Admin-TOTP das Enroll und Verify des Authenticator-Faktors ein. Optional Sicherheitsbenachrichtigungen „Passwort geändert“/„E-Mail geändert“ einschalten und Mail-Limit im Blick behalten.
6. **Authentication → Rate Limits** prüfen: Email- und IP-basierte Auth-Limits nicht abschalten; kontrolliere auch Login-/Token-Limits soweit das Dashboard sie anbietet. Das Login-Limit wirkt serverseitig, keine bloße UI-Sperre. Kein CAPTCHA-Dienst ist eingebunden; gegen verteilten Bot-Missbrauch helfen diese Limits nur begrenzt. Bei Auffälligkeiten öffentliche Anmeldung deaktivieren und vorübergehend nur einladen. **Authentication → Sessions**: Access-Token z. B. 15 Minuten (`900` Sekunden); Laufzeiten für komplette Auth-Sessions sind im Free-Tarif nicht nativ einstellbar. SDK-Refresh bleibt aktiv.
7. **SQL Editor → New query → Run:** Den kompletten Inhalt von `supabase/usermanagement.sql` einfügen. Die Transaktion ergänzt Profile und Policies; bestehende Serien, Scheine, Eigentümer und Fotos bleiben. Nicht gleichzeitig alte Schema-Dateien erneut ausführen: Das würde teils alte Policies wiederherstellen. Zuerst in einer Testdatenbank danach die Testdatei `supabase/tests/account-rls.sql` ausführen. Sie arbeitet mit fiktiven Datensätzen und einem Rollback.
8. **Admin festlegen:** Unter **Authentication → Users** UID deines bestätigten Kontos kopieren. Empfehlenswert ist ein separates, nur dafür benutztes Konto, das du in Supabase anlegst und kontrollierst. Im SQL Editor ausführen, mit deiner tatsächlichen UID (nicht der E-Mail):

   ```sql
   update public.profiles
   set role = 'admin'
   where id = 'DEINE-USER-UID' and is_active and not deleting
   returning id, display_name, role;
   ```

   Prüfe, dass genau eine Zeile zurückkommt. Ein Rollenwechsel zurück zu `user` erfolgt durch den Betreiber im SQL Editor, nicht in der App. Halte mindestens einen aktiven, funktionierenden Admin und einen abgesicherten Supabase-/GitHub-Betreiberzugang unabhängig von der App bereit. Melde dich erstmalig über **Kontomenü → Administration** an und richte TOTP anhand des angezeigten Einrichtungsschlüssels in deiner Authenticator-App ein (QR-Code oder Einrichtungsschlüssel). Diesen Schlüssel nicht weitergeben.
9. **Edge Functions:** In Supabase **Edge Functions → Secrets** den nicht geheimen Konfigurationswert `BANKNOTE_SITE_URL` mit der exakten App-URL aus Schritt 3 anlegen. Die Plattform stellt Projekt-URL und Secret-/Publishable-Keys nur im Funktions-Runtime bereit. Du legst keinen Brevo-Key als Edge Secret an; der SMTP-Key bleibt nur unter SMTP Settings. Deploy aus dem Projektordner. Falls die CLI noch fehlt (Mac: `brew install supabase/tap/supabase`), installiere sie. Falls noch keine `supabase/config.toml` existiert, einmal `supabase init`. „Project Ref“ ist der Teil vor `.supabase.co`, nicht der Anzeigename `banknotenalbum`.

   ```bash
   supabase login
   supabase functions deploy banknote-account --project-ref DEIN-PROJECT-REF --no-verify-jwt
   ```

   `--no-verify-jwt` betrifft nur den Gateway-Vorfilter dieser einen Funktion: Der Handler prüft den Bearer **immer selbst** über `getUser()` und die DB (auch mit neuen und alten Signing-Keys). Ohne validierte Sitzung und Rechte gibt es keinen privilegierten Aufruf. Ändere dieses Flag nicht für andere Funktionen. Der Plattform-Secret-Key bzw. Legacy-`service_role` muss verfügbar sein, darf aber nie im Public-Build stehen.
10. **GitHub Pages:** Patch vom Stand Sammlungswerkstatt verwenden. `npm install` (Supabase JS >= 2.102 für `current_password`), `npm test`, `npm run build`; geänderte `package-lock.json` mit committen. `VITE_SUPABASE_URL` und `VITE_SUPABASE_PUBLISHABLE_KEY` bleiben die einzigen öffentlichen Supabase-Konfigurationswerte in GitHub. Nach Push auf `main` baut der vorhandene Workflow. Prüfe zunächst Login, Reset, Admin und REST-Tests; **Allow new users to sign up** erst danach für einen begrenzten Registrierungstest einschalten, und bei Problemen wieder aus. Die echten SMTP-/E-Mail-Tests sind ausdrücklich nicht durch Syntaxprüfung ersetzbar.

## 4. Testplan und Freigabe

Zwei ausführbare Integrationsprüfungen sind enthalten: `supabase/tests/account-rls.sql` (im separaten Projekt als SQL-Editor-Abfrage, am Ende Rollback) und `supabase/tests/account-rest-smoke.mjs` (direkte HTTP-Anfragen mit drei Test-Tokens). Für die zweite Prüfung brauchst du die kurzlebigen Zugriffstokens der Testkonten A, B und Admin mit TOTP, eine bekannte ID eines Scheins von B, eine Test-Projekt-URL und den Publishable Key. Hinterlege `BANKNOTE_TEST_ONLY=yes`, `BANKNOTE_TEST_URL`, `BANKNOTE_TEST_PUBLISHABLE`, `BANKNOTE_TEST_A`, `BANKNOTE_TEST_B`, `BANKNOTE_TEST_ADMIN` und `BANKNOTE_TEST_B_NOTE` in einer temporären Datei außerhalb des Repositorys. Ausführen mit `node --env-file=/pfad/zur/test.env supabase/tests/account-rest-smoke.mjs`. Die Probe sendet u. a. einen PATCH an den Testschein von B, der abgelehnt werden muss. Tokens nicht teilen oder protokollieren; Datei sofort wieder löschen.

| Test | Soll |
|---|---|
| Registrieren mit fremder Testmailbox | Eine Brevo-Mail vom verifizierten Absender, vor Bestätigung kein Album, danach leeres eigenes Album. Ein Link aus einer anderen Browser-Session funktioniert nach dem Bestätigungsklick. Abgelaufene und wiederverwendete Links schlagen fehl. |
| Login, Logout und Refresh | Generische Antwort bei Fehlern. Login und Tab-Reload funktionieren, danach Logout. Ehemaliger JWT öffnet keine Sammlung mehr, sobald die Session weg ist. Kein Fremd-Adminload. |
| Passwort | Änderung direkt per SDK ohne richtiges Altpasswort abgelehnt. Reset mit einmaligem Brevo-Link funktioniert **ohne** Altpasswort; mit neuem Passwort einloggen. Eine Einladung funktioniert gleichermaßen. |
| E-Mail | Alte Adresse bleibt, bis die nötigen Bestätigungen für beide Adressen vorliegen. Admin-Vorschlag ändert die Auth-Adresse nicht. Danach Login mit neuer Adresse. |
| Zwei Nutzer + Admin | Mit A und B getrennte Alben füllen; A (auch mit `user_metadata.role=admin`) sieht B nicht. Unbekannte Route und Admin-Route gleich. Direkt Admin-Endpoint und Foto-RPC → 404. Admin ohne TOTP liest B nicht. Mit TOTP nur SELECT. |
| Direkte Zugriffe | Query `banknote_notes` mit `owner_id` von B als A → leeres Array. Als Admin mit TOTP → lesbar, aber PATCH/DELETE/POST auf B direkt → verweigert. Owner-RPC mit B-ID ändert nichts bei B. `banknote_account_operation` darf vom Publishable Client nicht ausgeführt werden. |
| Rollenentzug | Adminrolle im SQL Editor entziehen; ohne Relogin muss vorhandener JWT beim nächsten Request abgewiesen werden. Rolle für Test ggf. danach wiederherstellen. In der App verschwindet der Link nach erneuter Profilabfrage. |
| Online | A öffnet Album und interagiert, Admin aktualisiert Nutzerliste: aktiv. Nach Logout offline (wenn keine weitere aktive Sitzung); bei bloßem Schließen nach etwa fünf Minuten. |
| Admin-Sperre und Löschung | Sperren → auch vorhandener JWT sieht keine eigene Sammlung; Freigabe → neu anmelden. Löschung nur mit Testkonto: Profil, Serien, Scheine, Fotos und Filter weg. Eigene Admin-Löschung abgewiesen. |
| Registrierung/SMTP-Fehler | Fehlende Zustellung in **Brevo Transactional → Logs** und **Supabase Logs → Auth** prüfen; keinen Link/Token/Screenshot mit Zugangsdaten teilen. Text bleibt ohne Konten-Aufzählung. |
| Client-Assets | `dist` enthält keine Supabase-Secret-/Service-Role-Key-Werte und keine SMTP-Daten. Nur Publishable Key und öffentliche Projekt-URL. |

SMTP-Klickpfade können sich ändern. Anbieter-Doku: [Brevo Domain-Authentifizierung](https://help.brevo.com/hc/en-us/articles/12163873383186), [Supabase Custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [Auth-Mailvorlagen](https://supabase.com/docs/guides/auth/auth-email-templates), [Passwort-Sicherheit](https://supabase.com/docs/guides/auth/password-security), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Edge Functions](https://supabase.com/docs/guides/functions). Passe vor einem öffentlichen Start Datenschutzhinweise, Kontakt für Kontofragen, Admin-Leserechte, Log- und Backuplöschfristen an deinen Betrieb an. Admin-Logs haben in diesem Patch keine automatische Löschfrist; definiere und prüfe eine passende Frist. Bei Problemen: offene Anmeldung deaktivieren und Projekt nicht durch erneutes Einspielen alter Migrationsdateien zurücksetzen.
