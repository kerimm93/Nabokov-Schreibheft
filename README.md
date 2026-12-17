# Nabokov · Schreibheft v0.2.1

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
4. Den Worker bereitstellen. Optional per Wrangler: worker/wrangler.example.jsonc nach worker/wrangler.jsonc kopieren, die Platzhalter ersetzen und im worker-Ordner per npx wrangler deploy bereitstellen; mit npx wrangler secret put NOTION_TOKEN und npx wrangler secret put APP_ACCESS_KEY die Secrets setzen. Die lokale Wrangler-Konfiguration wird von Git ignoriert. Vor dem Deployment eines bestehenden Workers unbedingt prüfen, dass bestehende Secrets erhalten bleiben.
5. In Nabokov den Tab Notion öffnen und die URL des **eigenen** Workers sowie den APP_ACCESS_KEY eintragen. Das Notion-Token wird niemals im Frontend eingegeben. Verbinden und abrufen wählen.

Cloudflare-Dokumentation: https://developers.cloudflare.com/workers/

## Sicherheitsmodell

Ein Worker ist für eine private Sammlung vorgesehen und prüft bei jedem lesenden API-Aufruf den App-Zugangsschlüssel. Die CORS-Liste dient nur als zusätzliche Browser-Schutzmaßnahme und ersetzt keine Authentifizierung. Auch abgelehnte Anfragen können Worker-Kontingent verbrauchen, wenn der Endpunkt bekannt ist. Ein separates Rate-Limit ist in diesem Pilot nicht enthalten. Verbrauch im eigenen Cloudflare-Konto beobachten.

Der Endpunkt wird nur lokal gespeichert, der Zugangsschlüssel nur im Arbeitsspeicher der Sitzung gehalten. Notion-Metadaten und bereits geöffnete Texte werden unverschlüsselt im lokalen Browser gespeichert. Nur vertrauenswürdige Geräte und eine vertrauenswürdige App-Instanz verwenden. GitHub-Pages-Projekte unter derselben Origin können sich Browserspeicher teilen. Sperren entfernt nur den Schlüssel, nicht den Cache; Notion-Cache löschen entfernt die lokale Kopie. Lokale Entwürfe regelmäßig sichern. Keine persönlichen Backups oder lokalen Konfigurationen committen.

## Stand und Grenzen

- Der Notion-Pilot liest Schema, paginierte Metadaten und geöffnete Texte. Offline verfügbar sind die zuvor lokal gespeicherten Angaben. Bilder/Anhänge werden nicht heruntergeladen.
- Das konfigurierbare Demo-Schreibprofil ist von der tatsächlichen Notion-Sammlung getrennt; es gibt noch keine Schreiboperation nach Notion. Die lokale Synchronisationsdemo ist keine echte Notion-Synchronisation.
- Tests: node worker/test-worker.mjs simuliert die Notion-API, prüft Authentifizierung, CORS, Pagination, SID und Fremdseitenschutz. Kein vollständiger Live-End-to-End-Test.
- Vor öffentlicher Weitergabe eine Lizenz bewusst auswählen; dieses Paket legt keine Lizenz fest.
