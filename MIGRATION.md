# Shelly ZEPRA 2.0.3

Version 2.0.3 verwendet den Paketnamen `homebridge-shelly-zepra` und die Plattform `ShellyZepra` aus Version 1.2.8. Die Geräte, Apple-Home-IDs, Scenes und vorhandenen Einstellungen bleiben erhalten. Ohne neue Transportwahl laufen lokale Geräte weiter über HTTP und Cloud-Geräte über ihren Cloud-Zugang.

## Bestehende Installation aktualisieren

1. Ein Homebridge-Backup erstellen. Das V2-Paket aktualisiert die bestehende ZEPRA-Installation unter demselben Namen.
2. Das Archiv `homebridge-shelly-zepra-2.0.3.tgz` auf den Homebridge-Host kopieren und im dortigen Homebridge-Terminal installieren. Für den üblichen Installationspfad:

   ```bash
   npm install --prefix /var/lib/homebridge /tmp/homebridge-shelly-zepra-2.0.3.tgz
   ```

3. ZEPRA über Homebridge neu starten und zunächst die vorhandenen Geräte in Apple Home und im Reiter **Verbindungen** prüfen. So entsteht zunächst eine Vergleichsmessung mit den bisherigen Verbindungswegen.
4. Die Umstellung im Setup eines einzelnen Geräts vornehmen, dann speichern und die ZEPRA-Bridge neu starten. Danach Statuswerte, die bestehende Apple-Home-Kachel und die verwendeten Funktionen prüfen. Automatische Befehle für dasselbe Gerät sollen beim Test von einer Instanz kommen.

## Virtuelle Schalter und Scene-Vorlagen

Neue Apple-Home-Bedienelemente legst du unter **Scene → Virtuelle Schalter** an. Bereits in der Beta angelegte Einzelsteuerungen behalten ihre Kennungen und Zuordnungen. Eine kopierte Scene startet deaktiviert und erhält eine neue Kennung. Im [Leitfaden zu virtuellen Schaltern](SCENE-CONTROLS.md) stehen die unterstützten Profile und die Anforderungen an Rückmeldungen.

## i4 und andere physische Taster

Unter **Eingänge / i4 / Add-on → Taster in Apple Home** kannst du **Einzelgerät pro Taster** auswählen. Nach dem Wechsel können die betroffenen Taster neue Raum- und Automationszuordnungen benötigen. In Apple Home ordnest du die Szene im Zubehör unter **Einmal drücken** zu. Automatisch erzeugte Ein- und Ausgangsnamen folgen der Shelly-Komponentennummer ab null.

## WebSocket und Matter

- WebSocket verbindet sich direkt mit der lokalen Shelly-Schnittstelle. Passende Shellys können Statusänderungen auf derselben Verbindung melden. Die Einstellungen für ausgehende WebSockets am Shelly sind davon unabhängig.
- Matter benötigt eine eigene ZEPRA-Child-Bridge, aktiviertes Matter auf dem Shelly und ein offenes Kopplungsfenster. Einen neuen Shelly zunächst mit IP und Shelly-ID speichern und die ZEPRA-Bridge neu starten. Danach **Gerät prüfen** und unter **Verbindungen** mit dem Zahlencode koppeln. V2 prüft die verfügbaren Funktionen im Hintergrund. Danach **Matter** im Gerätesetup auswählen, speichern und die Bridge neu starten. Der bisherige Transport arbeitet bis zur gespeicherten Umstellung weiter.
- Die V2 unterstützt den Behang und gemeldete Lamellenpositionen sowie einen kompatiblen Ein/Aus-Kanal. Geräte mit nicht abgedeckten Funktionen wie Dimmen, BTHome oder Energiemessung bleiben auf WebSocket oder HTTP. Eine reine Behangsteuerung erfordert eine bewusste Freigabe und ist nur möglich, wenn keine konfigurierte Sonnen- oder Windfunktion die Lamellen benötigt.
- Für einen bereits im separaten Verbindungspiloten gekoppelten Shelly öffnet der vorhandene Matter-Controller ein zusätzliches Kopplungsfenster. V2 führt eine eigene Matter-Verbindung. Vor dem Umschalten die Zuordnung und Vollständigkeit des Geräts prüfen.
- **Lamellenposition beibehalten** steht bei den Lamellenoptionen des einzelnen Raffstores. Mit aktivierter Option wird der vorherige Winkel erst nach bestätigter Zielhöhe und Stillstand wieder gesetzt. Stopp und Windalarm verwerfen eine wartende Korrektur.
- **Verbindung** steht im lokalen Gerätesetup über ID und Gerätetyp. Der Neustartplan bleibt separat pro Gerät. Wenn er aktiviert ist, laufen Neustarts bei HTTP und Matter über HTTP und bei WebSocket über WebSocket. Bei Matter wird HTTP nur zum fälligen Neustart und für seine Vorprüfungen verwendet. Beim Raffstore wird der Neustart bei Fahrt, ausstehendem Fahrbefehl oder Windalarm verschoben.
- Das Symbol rechts auf eingeklappten Gerätekarten zeigt den eingestellten Verbindungsweg und leuchtet je nach Status grün (erreichbar), rot (offline oder veraltet) oder weiß (Status unbekannt). Die Kurzinfo am Symbol nennt den Verbindungsweg und Status. Der Reiter **Verbindungen** bietet weitere Angaben zur Erreichbarkeit.

## BLU Motion ZB

Der BLU Motion ZB überträgt am lokalen BTHome-Host die Helligkeitsstufe **Dunkel**, **Dämmerung** oder **Hell** (Objekttyp `0x64`). Anders als beim ursprünglichen BLU Motion handelt es sich nicht um einen Lux-Messwert. Die Stufen erscheinen in den Statusansichten und können in Scenes als Zustandsbedingung ausgewählt werden, beispielsweise **Helligkeitsstufe ist Dunkel**. Fehlende, ungültige oder veraltete Daten erfüllen keine Bedingung.

Eine bestehende Zuordnung zu `bthomedevice:200..299` genügt; permanente Sensor-ID und Komponenten müssen nicht geändert werden. In den Sensor-Einstellungen kann zusätzlich **Shelly BLU Motion ZB** gewählt werden. Die Daten kommen weiterhin über die bereits eingerichteten BTHome-Komponenten des lokalen Shellys; diese Erweiterung richtet keinen Zigbee-Koordinator ein. Bewegung, Batterie und bestehende Lux-Sensoren behalten ihre bisherige Auswertung.

Die Helligkeitsstufe wird als eigene schreibgeschützte HomeKit-Charakteristik bereitgestellt. Apple Home zeigt solche eigenen Sensortypen nicht zwingend an. Statusansicht und Scenes im Plugin unterstützen die drei benannten Stufen direkt. Es erfolgt keine Umrechnung in Lux.

Bestätigt der Shelly-Host für einen Sensor die Modell-ID 5 (ursprünglicher BLU Motion), lässt das Plugin dessen nicht unterstützte Helligkeitsstufen-Komponente gezielt weg. Lux, Bewegung und Batterie bleiben nutzbar. Entscheidend ist die tatsächlich gemeldete Modellkennung, nicht die Auswahl im Plugin; bestehende Zuordnungen eines ZB-Sensors funktionieren weiter. Die Komponente wird auf dem Shelly selbst nicht gelöscht.

## Timeout-Vergleich

Der Monitor zählt abgeschlossene Transportvorgänge, Timeouts und sonstige Fehler pro Gerät. Er zeigt die Dauer der bestätigten bzw. fehlgeschlagenen Vorgänge getrennt von der Zeit der letzten gemeldeten Zustandsänderung. Die Zeit bis zur Anzeige in Apple Home oder bis zur tatsächlichen Motorbewegung wird am Gerät geprüft. Ein HTTP-Aufruf kann intern einen Leseversuch wiederholen. WebSocket-RPC, Verbindungsaufbau und Matter-Befehle haben unterschiedliche Messgrenzen.

Die Liste zeigt **Gerät**, **Verbindungsweg** und **Zustand**. Ein Klick auf den Gerätenamen öffnet die Messwerte und früheren Messfenster. Die drei Spalten sind sortierbar. Beim Aktualisieren bleiben Sortierung und geöffnete Geräte erhalten. **CSV exportieren** bereitet die vollständige Tabelle in der gewählten Reihenfolge zum Download vor. Ein sichtbarer Download-Link bleibt für diesen Export erhalten. Firefox öffnet die benannte CSV-Datei über einen neuen Tab; der Browser übernimmt den Download. Falls der Browser den Download blockiert, lässt sich der vollständige CSV-Text anzeigen und kopieren. Die automatische Aktualisierung läuft bei sichtbarem Reiter **Verbindungen** und gilt für die geöffnete Oberfläche.

**Messbeginn** und **Letzter Messabschluss** stehen in den Gerätedetails und als eigene CSV-Spalten. Sie stammen aus dem aktuellen Zählerfenster, nicht aus der Zeit der letzten Statusmeldung oder des Exports. Angezeigt wird die Browserzeitzone mit Zeitzonenkürzel. Ohne Messwerte bleiben die Zeitgrenzen unbekannt. Die aktuelle Messung beginnt nach jedem Start der Child-Bridge neu; das letzte frühere Fenster je Verbindungsart bleibt separat unter **Vorherige Messungen** erhalten. Ein Neuladen der Browserseite setzt keine Zähler zurück.

Im **Verbindungsmonitor** lässt sich die **Aufbewahrung in Tagen** zwischen 1 und 90 wählen; Vorgabe sind 30 Tage. Der Wert wird dauerhaft übernommen, ohne die Bridge neu zu starten. Eine kürzere Aufbewahrung begrenzt die verfügbaren Messdaten dauerhaft. Eine spätere Verlängerung stellt gelöschte oder zuvor ausgeblendete ältere Daten nicht wieder her. Dateien werden tageweise bereinigt: Ein noch teilweise gültiger Archivtag kann auf dem Datenträger bis knapp einen zusätzlichen Tag umfassen; im Bericht gilt weiterhin die gewählte Aufbewahrungsgrenze.

Für **Zeitraum-CSV** Start und Ende mit Datum und Uhrzeit wählen. Gespeichert werden minütliche Summen abgeschlossener Transportvorgänge; die Endzeit begrenzt das Fenster und ist selbst nicht enthalten. Die Auswahl 10:00 bis 11:00 umfasst somit die Abschlussminuten von 10:00 bis 10:59. Fehlende Aufzeichnungszeit oder unvollständige Archive werden angezeigt. Aktuelle Gerätezustände und Sensorwerte werden nicht nachträglich als historische Daten ausgegeben. Frühere Gesamtzähler aus älteren Plugin-Versionen lassen sich nicht in frei wählbare Teilzeiträume zerlegen; das neue Archiv beginnt mit der Installation dieses Updates.

**Zähler zurücksetzen** startet ein neues aktuelles Messfenster. Das Messarchiv bleibt erhalten. Der Reset löst keine Steuerung, Verbindungstrennung oder Geräteneustarts aus.

Das Archiv enthält Identität und Verbindung des Geräts sowie Anfrage-, Timeout- und Fehlerzähler und Laufzeiten, keine Anfrage-/Antwortinhalte oder Zugangsdaten. Abgeschlossene Tagesdateien werden komprimiert. Ein Modelllauf passend zum Geräteumfang der lokalen Testanlage ergab etwa 30 MiB für 30 Tage; eine bewusst hohe Modelllast etwa 89 MiB. Das sind Größenabschätzungen anhand des Speicherformats, keine Messung des Pi-Verbrauchs. Die tatsächliche Größe hängt von Geräten und Vorgängen ab.

Unter **Allgemeine Einstellungen → Plugin** beträgt das neue **Zeitlimit für lokale Leseabfragen** standardmäßig 15 Sekunden. Ganze Werte von 8 bis 60 Sekunden sind möglich; mit 8 Sekunden lässt sich das bisherige Limit vergleichen. Die Einstellung gilt für freigegebene lokale HTTP- und WebSocket-Leseabfragen, auch für die Identitätsprüfung vor einer Steuerung. Der eigentliche Schreibaufruf und der WebSocket-Verbindungsaufbau behalten ihr Acht-Sekunden-Limit. Es gibt keine zusätzlichen Befehlswiederholungen. Nach Änderungen die Child-Bridge über die Homebridge-Oberfläche neu starten.

Das längere Limit kann verzögerte Antworten abfangen. Bei ausbleibenden Antworten wartet die Gerätewarteschlange entsprechend länger; vorhandene HTTP-Lesewiederholungen können die gesamte Wartezeit zusätzlich erhöhen. Matter-Offlinemeldungen, Verbindungsabbrüche und Cloud-Anfragebegrenzungen werden damit nicht behoben. Der Langzeitvergleich an den realen Geräten steht aus.

Für den Vergleich zuerst mehrere Stunden HTTP messen, danach unter ähnlicher Nutzung einen anderen Transport testen. Die aktuelle Messung und das letzte frühere Messfenster je Transport bleiben getrennt. Vergleiche die Anzahl der Timeouts immer mit der Anzahl der Vorgänge. Bei einem Ausfall bleibt der gewählte Transport sichtbar.

## Prüfumfang

Für Beta.10 bestehen 757 automatisierte Tests mit Node 24/Homebridge 1 und Node 26/Homebridge 2. Zusätzliche Regressionen decken gleichzeitig den alten BLU Motion und das ZB-Modell, Status- und Scenequellen sowie die gezielte Bereinigung bereits gecachter HomeKit-Dienste ab. Ein ausschließlich lesender Abgleich mit den realen Komponenten bestätigte das Ausblenden der alten Helligkeitsstufe und den Erhalt von Lux, Bewegung, Batterie und der ZB-Stufe. Der Rohzustand auf dem Shelly wurde nicht verändert.

Für Beta.9 bestehen 747 automatisierte Tests mit Node 24/Homebridge 1 und Node 26/Homebridge 2. Dazu gehören Neustart-/Crash-Wiederherstellung ohne Doppelzählung, Aufbewahrung 1–90 Tage, beschädigte Dateien, Reset während laufender Anfragen und historische Berichte ohne erfundene Gerätezustände. Die Oberfläche wurde in Hell/Dunkel, mobil und in vier Sprachen geprüft; normale CSV-Link-Klicks funktionieren in den Firefox- und Edge-Hostframe-Tests. Ein ausschließlich lesender Abgleich am realen Shelly bestätigte zusätzlich drei Anfragen im Bericht sowie den Erhalt der Testmessungen und Aufbewahrung nach lokalem Reset und Neustart. Es wurden keine Gerätebefehle gesendet. Die Archivgröße wurde mit simulierten Minutenbatches abgeschätzt; der Langzeitbetrieb auf dem Pi bleibt zu beobachten.

Für Beta.8 bestehen 715 automatisierte Tests unter Node 24 und 26. Die neue Helligkeitsauswertung wurde zusätzlich mit den realen, ausschließlich gelesenen Komponenten eines Pro 4PM geprüft: Der BLU Motion ZB lieferte die Stufe Dämmerung bis in die Status- und Scene-Auswertung. Automatisierte Tests decken ungültige und veraltete Stufen sowie die schreibgeschützte Charakteristik mit Homebridge 1 und 2 ab. Statusansichten und Scene-Auswahl bestehen Browserprüfungen in Deutsch, Englisch, Französisch und Spanisch. Der normale CSV-Link-Klick wurde in Firefox und Edge mit eingebettetem Host-Fenster und dessen Browserbeschränkungen geprüft. Es wurden keine Steuerbefehle an reale Geräte gesendet.

Für Beta.7 bestehen 685 automatisierte Tests unter Node 26, einschließlich verspäteter Leseantworten, unveränderter Schreibfristen und fehlender Befehlswiederholung. Der CSV-Export wurde im hellen und dunklen Modus und in einem eingebetteten Fenster mit den Homebridge-Browserbeschränkungen geprüft; Download-Link, erneuter Download und Text-/Kopierfallback sind abgedeckt. Die neue Einstellung wurde im Desktop- und Mobilformat geprüft. Es wurden keine Steuerbefehle an reale Geräte gesendet.

Für den vorherigen V2-Stand lief die damalige Suite mit Node 24 und Homebridge 1.11.1, Node 24 und Homebridge 2.5.0 sowie Node 26 und Homebridge 2.5.0. Beide Homebridge-Versionen starteten V2 in einer echten lokalen Child-Bridge ohne Shelly-Geräte. Die realen Tests des separaten Verbindungspiloten bestätigten Höhen- und Lamellensteuerung sowie die Lamellenkorrektur per Matter und den Pro Dimmer 2PM per WebSocket. Ein Raffstore wurde auch in V2 erfolgreich gekoppelt und war nach dem Bridge-Start erreichbar. Der vergleichbare Laufzeittest von Beta.7 auf dem Pi steht aus.

## Rückkehr zu 1.2.8

Das bestehende Homebridge-Backup und die ursprüngliche ZEPRA-Konfiguration aufbewahren. Bei Bedarf das stabile Paket wieder installieren und die ZEPRA-Bridge neu starten. Die Matter-Controller-Daten liegen separat im Homebridge-Speicher.

```bash
npm install --prefix /var/lib/homebridge homebridge-shelly-zepra@1.2.8
```
