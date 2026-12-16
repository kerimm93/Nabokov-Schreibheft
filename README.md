# Nabokov – Schreibheft · v0.1 (Demo)

## Sofort ausprobieren
- index.html direkt öffnen (möglichst in einem aktuellen Chromium- oder Firefox-Browser). Alle Anwendungslogik, das Design und die UI sind in genau dieser Datei.
- Die drei sichtbaren Beispielzettel sind erfunden. Es werden keine echten Notion-Daten mitgeliefert.
- Unter Einstellungen lässt sich der Offline-Modus simulieren. Entwürfe werden lokal in IndexedDB beim Schreiben gespeichert. "Zettel ablegen" stellt einen unveränderlichen Erstellungsauftrag in die lokale Warteschlange.
- Die Demo-Synchronisation speichert ausschließlich innerhalb des Browsers in einem separaten Test-Object-Store. Sie hat noch keine Netzwerkverbindung zu Notion. Beim erneuten Synchronisieren dient die stabile UUID als Schlüssel; die Demo-Quittierung und der simulierte Remote-Insert erfolgen innerhalb einer IndexedDB-Transaktion.
- Die Ansicht "Statistik" zählt abgelegte Zettel (einschließlich noch ausstehender Aufträge) nach Art und Herkunft; leere Klassifikationen bleiben sichtbar.
- Feldname, Datentyp, Select-Optionen und Standardwerte können unter Einstellungen als JSON angepasst werden. Bestehende Werte bleiben gespeichert. Das ist noch keine dynamische Abbildung einer beliebigen Notion-Datenbank.
- Entwürfe können aus der Liste erneut geöffnet werden. Abgelegte oder importierte Zettel werden im MVP nur gelesen.
- Vor Experimenten oder Browserdatenlöschung einen JSON-Export machen. Ein Wiederimport des Backups ist in dieser Version noch nicht implementiert.

## GitHub Pages (späteres Hosting)
Die eigentliche App ist weiterhin index.html. Für echtes Offline-Öffnen der gehosteten Seite und PWA-Installation benötigt der Browser zusätzlich:
- sw.js – Service Worker (cached nur die App-Shell, nie spätere API-Antworten)
- manifest.webmanifest
- icon-192.png und icon-512.png

Diese fünf Dateien in die Wurzel eines GitHub-Pages-Projekts kopieren. Keine Notion-Inhalte, Backups oder Zugangsdaten veröffentlichen. Das bestehende öffentliche Nabokov-Repository wurde nicht geändert. Einen eigenen Test-Branch oder ein separates Repository verwenden, damit die alte Version erhalten bleibt. HTTPS verwenden und die App einmal online öffnen. Die tatsächliche Installierbarkeit hängt vom Browser ab; auf dem Palma muss sie praktisch verifiziert werden.

Bei Änderungen am App-Shell-Cache die Cache-Version in sw.js erhöhen.

## Offline-Test (manuell)
1. Die Seite mit den PWA-Dateien einmal online öffnen. Auf localhost kann das getestet werden: vom übergeordneten Ordner python3 -m http.server 8765 --directory prosa-pwa starten, dann http://127.0.0.1:8765/index.html öffnen.
2. Offline-Modus im Browser (oder auf dem Gerät Flugmodus) einschalten. Alternativ nur die Sync-Logik über "Offline simulieren" in Einstellungen testen.
3. Einen klar markierten Dummy-Zettel schreiben. Auf "Lokal gespeichert" warten.
4. App/Tab schließen, erneut öffnen und Titel und Text prüfen.
5. Zettel ablegen. Die Warteschlange soll 1 wartend anzeigen. Wieder schließen und offline öffnen.
6. Verbindung wiederherstellen (bei Simulation Schalter deaktivieren). 0 wartend erwarten.
7. Zettel in der Übersicht suchen und erneut synchronisieren. Test-Zettel darf genau einmal vorkommen.
8. Testen, indem die Art-Statistik aktualisiert wird; Anzahl soll unverändert bleiben.

Automatisiertes Skript: test_browser.py, benötigt Python Playwright mit installiertem Chromium. Lokalen Server wie in Schritt 1 starten; danach python3 prosa-pwa/test_browser.py. Für einen Systembrowser optional CHROMIUM_PATH=/pfad/zum/chromium setzen. Das Skript enthält einen Browser-Neustart (Tab schließen/öffnen), echten Offline-Browserzustand, Wiederverbindungsprüfung, Dublettenprüfung und einen Profiltest. Es konnte in der Erstellungsumgebung nicht ausgeführt werden, da das Chromium-Executable fehlte (Browserstartfehler). JavaScript-Syntax, Manifest und HTML wurden geprüft.

## Nächster Architektur-Schritt – echter Notion-Sync
GitHub Pages stellt ausschließlich die statischen Dateien bereit. Ein separater, authentifizierter HTTPS-API-Vermittler ist notwendig (z. B. ein kleiner Serverless Worker oder ein Flask-Backend auf einem geeigneten Host). Er:
- hält das Integrationstoken als serverseitiges Secret;
- beschränkt Zugriff auf freigegebene Data Sources, prüft Benutzeridentität und erlaubt nur explizite Origin(s) – CORS allein ist keine Authentifizierung;
- liest Notion-Schema, paginierte Data-Source-Rows und Page Blocks;
- liefert normalisierte Metadaten plus bestehende Relation-IDs; der Frontend-Cache bleibt lokal;
- nimmt priorisiert nur Create-Aufträge mit stabiler UUID an;
- braucht ein dauerhaftes Auftragsjournal. Bei unklarer Request-Antwort darf ein Create nicht blind erneut gesendet werden. Vor einer Wiederholung muss geklärt werden, ob die Seite bereits angelegt wurde (serverseitiger Beleg, Abgleich oder manueller Abgleich). Eine zusätzliche technische Markierung im Notion-Body bzw. Property wäre eine gesondert zu bestätigende Entscheidung.
- nutzt die aktuelle offizielle Notion-API, Berechtigungsprüfung, Pagination, Request-Limits und Retry-After.

Die echte Notion-Anbindung wurde in v0.1 bewusst nicht aktiviert. Keine Notion-Seite wurde angelegt, bearbeitet oder gelöscht. Die Freigabe für den ersten Testzettel in der bestehenden Datenbank ist geklärt; sobald die echte Verbindung steht, ausschließlich Dummy-Testdaten verwenden und den tatsächlichen Ende-zu-Ende-Test ausführen. Bis dahin dient der Prototyp zur Überprüfung von Bedienung und lokaler Persistenz, nicht als produktiver Zettelkasten.

## Schema der ursprünglichen Notion-Datenbank – fachliche Eckpunkte
- Zetteltitel in "Zettel", Text im Seiten-Body.
- SID optional, beim Altbestand Originalformat unverändert lassen. Expliziter Parent hat Vorrang vor abgeleiteter SID-Hierarchie.
- Herkunft und Entstanden am trennen von Erfasst am (systemverwaltet).
- In alten Zetteln sind Art und Entstehungsdatum oft leer. Keine automatische Klassifikation oder Ergänzung.
- Projektrelation und Kurzgeschichte bleiben getrennte Metadaten. Kanonische Szenen/Drafts sind nicht Teil dieses freien Zettelkastens.
- MVP-Default für neue Arbeitszettel: Zustand "Roh / frei", Herkunft "Neu in Notion", Art und SID optional. Der Entstehungstag wird für neu geschriebenes Material initial auf heute gesetzt und kann geändert/geleert werden; beim Import Altbestand keinesfalls automatisch heute verwenden.

Für die spätere allgemeine Nutzung: Eigentümer-spezifische Profile mit Data-Source-ID, Title-Property, ausgewählten Metadaten, Optionen und Standardwerten aus dem realen Schema importieren. Relations-, Date- und Rich-Text-Werte dürfen nicht verlustbehaftet umgeschrieben werden.
