# Nabokov · Schreibheft v0.3 · Schreibpilot

Ein lokales, offlinefähiges Schreibheft mit optionaler lesender Notion-Anbindung.

## Hosting ohne gemeinsamen API-Account

Die Oberfläche ist index.html. Für eine installierbare PWA werden zusätzlich die Manifestdatei, der Service Worker und die beiden Icons benötigt. Alle fünf Dateien liegen im Repository-Hauptordner. Auf GitHub Pages kann dieser Ordner direkt veröffentlicht werden.

Die Software enthält **keinen zentralen Worker-Endpunkt**, keine Notion-Zugangsdaten, keine reale Datenbank-ID und keine persönlichen Zettel. Ohne eine vom Nutzer selbst eingerichtete Verbindung arbeitet sie ausschließlich lokal. Jede Person betreibt ihren eigenen Worker und nutzt ihre eigenen Notion- und Cloudflare-Konten. Die öffentliche GitHub-Pages-Webseite kann geteilt werden; ein eigener GitHub-Fork ist optional.

## Lokaler Test

Im Hauptordner:

    python3 -m http.server 8765

Dann http://localhost:8765/index.html öffnen. Die HTML-Datei allein ist für die lokale Demo nutzbar; der vollständige PWA-Modus benötigt HTTP(S), außer localhost immer HTTPS.

## Optional: eigene Notion-Verbindung

1. In Notion eine interne Integration mit Leserechten erstellen; nur die gewünschte Sammlung für die Integration freigeben. Die Data-Source-ID ermitteln (nicht zwingend identisch mit der Datenbank-ID). Dokumentation: https://developers.notion.com/
2. Eigenen Cloudflare-Account und Worker einrichten. Die Datei worker/worker.mjs ist der Worker-Quellcode. In der Worker-Konfiguration zwei Textvariablen setzen: NOTION_DATA_SOURCE_ID (eigene Data-Source-ID) und ALLOWED_ORIGINS (exakte Frontend-Origin, z. B. https://dein-username.github.io oder http://localhost:8765; mehrere mit Komma trennen). Eine Origin enthält keinen Repository-Pfad. Keine Wildcards.
3. Zwei Worker-Secrets anlegen: NOTION_TOKEN (Token der eigenen Notion-Integration) und APP_ACCESS_KEY (separater zufälliger Schlüssel mit mindestens 32 Zeichen, beispielsweise mit openssl rand -hex 32 erzeugt). Beide ausschließlich als Secrets konfigurieren, nie im HTML, Repository oder in einem geteilten Export speichern.
4. Den Worker bereitstellen. Optional per Wrangler: worker/wrangler.example.jsonc nach worker/wrangler.jsonc kopieren, die Platzhalter ersetzen (für den reinen Lesezugriff den optionalen d1_databases-Abschnitt entfernen) und im worker-Ordner per npx wrangler deploy bereitstellen; mit npx wrangler secret put NOTION_TOKEN und npx wrangler secret put APP_ACCESS_KEY die Secrets setzen. Die lokale Wrangler-Konfiguration wird von Git ignoriert. Vor dem Deployment eines bestehenden Workers unbedingt prüfen, dass bestehende Secrets erhalten bleiben.
5. In Nabokov den Tab Notion öffnen und die URL des **eigenen** Workers sowie den APP_ACCESS_KEY eintragen. Das Notion-Token wird niemals im Frontend eingegeben. Verbinden und abrufen wählen.

Cloudflare-Dokumentation: https://developers.cloudflare.com/workers/

## Optional: Schreiben neuer Zettel aktivieren

Der Worker bleibt ohne D1-Binding read-only. Vor dem Aktivieren zunächst den Lesepiloten testen.

1. Im eigenen Cloudflare-Konto eine D1-Datenbank namens nabokov-sync-journal erstellen und worker/schema.sql ausführen. Die Datenbank-ID in der lokalen Wrangler-Konfiguration eintragen oder im Dashboard die D1-Datenbank unter dem Binding-Namen SYNC_JOURNAL hinzufügen. Die öffentliche Vorlage enthält nur Platzhalter.
2. Der Notion-Integration zusätzlich das Recht zum Einfügen von Inhalten geben; Aktualisieren oder Löschen von bestehenden Zetteln ist für diesen Pilot nicht erforderlich. Bestehende Secrets und die erlaubte Origin beibehalten.
3. Den neuen Worker bereitstellen und die App über HTTPS aktualisieren. Die gewünschte Sammlung mindestens einmal online verbinden; der Worker-Endpunkt und die Sammlung werden lokal gespeichert. Das Schreibprofil ggf. in den Einstellungen an das tatsächliche Schema anpassen.
4. Zum ersten Test nur einen klar markierten Testzettel schreiben. Offline auf „Für Notion ablegen“ klicken, App schließen und neu öffnen. Nach Wiederverbindung den App-Zugangsschlüssel erneut eingeben. Der Auftrag bleibt in IndexedDB erhalten und wird bei aktiver Verbindung geprüft.
5. Status und Notion prüfen: „bestätigt“ bedeutet, dass eine Seiten-ID aus dem Journal bestätigt ist. „prüfen“ bedeutet, dass Eingaben, Berechtigungen oder ein unklarer Zustand überprüft werden müssen. Nach ausdrücklicher Ablehnung kann der unveränderte Auftrag erneut geprüft werden, sofern der Worker ihn als wiederholbar markiert hat.

Das Journal speichert Auftrags-ID, Sammlungs-ID, Inhaltshash, Status, gegebenenfalls Notion-Seiten-ID und Zeitstempel – keinen Prosatext und keine Tokens. Es darf nicht zurückgesetzt, gelöscht oder ausgetauscht werden, solange alte Aufträge existieren. Bei einer mehrdeutigen Notion-Antwort (z. B. Verbindungsabbruch während der Erstellung) verzichtet der Worker auf eine erneute Erstellung; den Bestand in Notion manuell prüfen. Eine Anfrage, deren erfolgreiche Notion-Seiten-ID bereits im Journal steht, ist dagegen gefahrlos wiederholbar. Ohne ein transaktionales Notion-Idempotenzprotokoll gibt es keine absolute Exactly-once-Garantie.

Pilotgrenzen: Titel 2.000, Text 30.000 Zeichen; einfacher Text, keine Formatierungsbearbeitung, keine Relations-Schreiboperationen, keine Änderung bestehender Seiten. Nach dem Ablegen ist der Auftrag unveränderlich; bei Eingabefehlern Text aus der lokalen Detailansicht sichern und Ursache prüfen. Ein korrigierter neuer Auftrag darf erst nach sicherem Ausschluss einer bereits erfolgten Erstellung abgelegt werden. Eine Browser-Registerkarte pro Gerät verwenden. Die Notion-Liste kann nach erfolgreichem Sync erneut abgerufen werden.

## Sicherheitsmodell

Ein Worker ist für eine private Sammlung vorgesehen und prüft bei jedem API-Aufruf den App-Zugangsschlüssel. Die CORS-Liste dient nur als zusätzliche Browser-Schutzmaßnahme und ersetzt keine Authentifizierung. Auch abgelehnte Anfragen können Worker-Kontingent verbrauchen, wenn der Endpunkt bekannt ist. Ein separates Rate-Limit ist in diesem Pilot nicht enthalten. Verbrauch im eigenen Cloudflare-Konto beobachten.

Der Endpunkt wird nur lokal gespeichert, der Zugangsschlüssel nur im Arbeitsspeicher der Sitzung gehalten. Notion-Metadaten und bereits geöffnete Texte werden unverschlüsselt im lokalen Browser gespeichert. Nur vertrauenswürdige Geräte und eine vertrauenswürdige App-Instanz verwenden. GitHub-Pages-Projekte unter derselben Origin können sich Browserspeicher teilen. Sperren entfernt nur den Schlüssel, nicht den Cache; Notion-Cache löschen entfernt die lokale Kopie. Lokale Entwürfe regelmäßig sichern. Keine persönlichen Backups oder lokalen Konfigurationen committen.

## Stand und Grenzen

- Der Notion-Pilot liest Schema, paginierte Metadaten und geöffnete Texte. Offline verfügbar sind die zuvor lokal gespeicherten Angaben. Bilder/Anhänge werden nicht heruntergeladen.
- Neue Zettel werden nur nach ausdrücklichem Ablegen für Notion erstellt. Die lokale Demo bleibt separat. Das konfigurierbare Schreibprofil muss zur gewählten Notion-Sammlung passen; unbekannte Eigenschaften, Auswahlwerte und nicht unterstützte nichtleere Felder werden abgewiesen. Bestehende Zettel, Beziehungen und das Notion-Schema werden nicht verändert.
- Tests: node worker/test-worker.mjs simuliert die Notion-API, prüft Authentifizierung, CORS, Pagination, SID und Fremdseitenschutz. Zusätzlich prüft node worker/test-create.mjs (Node 24) mit SQLite und simulierter Notion-API Wiederholung, konkurrierende Aufträge, Fehler, eine verlorene Antwort und die serialisierte lokale Outbox. Kein vollständiger Live-End-to-End-Test.
- Vor öffentlicher Weitergabe eine Lizenz bewusst auswählen; dieses Paket legt keine Lizenz fest.
