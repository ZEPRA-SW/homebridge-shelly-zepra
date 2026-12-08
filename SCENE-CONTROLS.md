# Virtuelle Schalter und Scenes

Unter **Scene → Virtuelle Schalter** kannst du Taster, Schalter und weitere Apple-Home-Bedienelemente anlegen und mit Scenes verknüpfen.

## Scenes als Vorlage kopieren

Mit **Scene kopieren** legst du eine ausgeschaltete Kopie an. Sie übernimmt Bedingungen, Zeitplan, Aktionen und Wartezeiten. Die bisherigen Apple-Home-Bedienelemente und Zuordnungen gehören weiterhin zur Vorlage. Bei übernommenen Regleraktionen verwendet die Kopie zunächst den gespeicherten festen Wert. Für einen manuellen Start ordnest du die Kopie unter **Virtuelle Schalter** einer Betätigung zu.

Unter **Zielgerät und Funktion** stehen die Geräte in derselben Gruppen- und Namensreihenfolge wie in der Geräteauswahl der Bedingungen. Die Zielauswahl zeigt die verfügbaren Aktionsfunktionen.

## Frei belegbare virtuelle Schalter

Unter **Scene → Virtuelle Schalter** ein Zubehör anlegen. Ein Zubehör erhält einen eigenen Namen und bis zu 16 benannte Kanäle. So lassen sich etwa vier Taster oder mehrere unabhängige Schalter als ein HomeKit-Zubehör anlegen. Bis zu 50 solcher Zubehörgruppen sind möglich. Die endgültige Kachelaufteilung, Symbole, Farben und Bedienansichten bestimmt Apple Home. Ein gemeinsames Zubehör garantiert daher keine bestimmte Einzelkachel, besonders bei gemischten Gerätetypen.

Der Katalog enthält 24 klar begrenzte Profile:

| Bereich | Profile |
| --- | --- |
| Schalten | Schalter, Taster, Steckdose |
| Beleuchtung | Licht, Dimmer, Farblicht, Weißlicht mit Farbtemperatur |
| Öffnungen | Beschattung, Lamellen, Fenster, Tür, Garagentor, Schloss |
| Alarm | Alarmanlage mit Zuhause, Abwesend, Nacht und Aus |
| Klima | Ventilator, Luftreiniger, Thermostat, Heizen/Kühlen, Luftbefeuchter |
| Wasser | Ventil, Bewässerung, Wasserhahn |
| Medien | Fernseher, Lautsprecher (experimentell) |

Die dauerhaften Zubehör- und Kanal-IDs beibehalten, damit Apple Home die Kanäle wiedererkennt. Eine Kopie erhält neue IDs. Namen können geändert werden. Optionale Funktionen wie Farbanpassung, Geschwindigkeit oder zusätzliche Messwerte werden nur bei Auswahl bereitgestellt.

Für jede angebotene Bedienfunktion eine Scene zuordnen. Möglich sind je nach Typ etwa **Ein**, **Aus**, ein bestimmter Alarmmodus oder jede Änderung eines Sollwerts. Ein Taster löst bei Ein aus und springt anschließend zurück. Ein Schalter behält seinen logischen Zustand; Ein und Aus können getrennte Scenes erhalten. Eine gespeicherte Stellung wird nach einem Neustart ohne erneute Auslösung wiederhergestellt. Es werden keine ausstehenden Gerätebefehle nachgesendet.

Bei ausdrücklich als Prozentwert gekennzeichneten Funktionen kann der eingegebene Wert an passende Scene-Aktionen weitergegeben werden. Diese Aktionen benötigen **Reglerwert verwenden**; automatische Starts nutzen deren festen Ersatzwert. Temperaturen, Winkel, Farbwerte und Laufzeiten bleiben in ihrer jeweiligen Einheit und werden nicht in Prozent umgerechnet. Andere Felder können über feste Werte gezielt unterschiedliche Scenes auslösen.

Scene-Sperren, Zeitfenster, Zwischenbedingungen und Geräteschutz gelten weiterhin. Eine laufende Scene wird nicht parallel erneut gestartet. Ein abgelehnter oder fehlgeschlagener Start wird nicht automatisch wiederholt.

## Rückmeldungen und besondere Profile

Sollwerte und tatsächliche Gerätezustände sind getrennt. Für Profile mit Istwerten eine passende aktuelle Quelle konfigurieren oder den logischen Istwert ausdrücklich durch eine Scene setzen. Eine eingerichtete Quelle bleibt maßgeblich; ist sie nicht erreichbar oder veraltet, wird kein früherer gespeicherter Wert als aktuelle Messung verwendet. Ein vorgegebener Zielwert bestätigt weder eine erreichte Position noch eine verriegelte Tür, Temperatur oder einen scharfen Alarm. Fehlende Rückmeldungen können in Apple Home als nicht verfügbar erscheinen.

Die vier Alarm-Modusnamen sind von Apple Home vorgegeben. Der Zubehörname und die Scene-Zuordnungen sind frei. Die Alarmanzeige kann zusätzlich den ausgelösten Alarmzustand erhalten; dieser ist kein fünfter auswählbarer Zielmodus.

Fernseher benötigen ein eigenes Zubehör und werden in Apple Home zusätzlich separat gekoppelt. Benannte Eingänge sowie unterstützte Fernbedienungs- und Lautstärkebefehle können Scenes auslösen. Die experimentellen Medienprofile erzeugen keinen AirPlay-Player und keinen HomePod. Bewässerung und Wasserhahn können auf konfigurierte Ventilkanäle desselben Zubehörs verweisen. Die Profile emulieren keine Shelly-Hardware und erscheinen nicht in der Shelly-App.

Virtuelle dauerhafte Zustände sind auch als Scene-Quellen und Ziele verfügbar. Kurze Tasterimpulse und reine Befehle werden direkt an Scenes gebunden, nicht durch periodisches Abfragen als Sensorereignis ausgewertet. Erkannte gegenseitige Auslösungs- und Rückmeldungsschleifen werden abgewiesen.

## Bestehende Einzelsteuerung je Scene

Die bisherige Einzelsteuerung bleibt für vorhandene Zuordnungen erhalten. Unter **Scene → Scenes** zeigt ein Bestandshinweis den gespeicherten Typ und Namen. Dort lassen sich keine neuen alten Bedienelemente mehr anlegen oder deren Typ/Namen bearbeiten. Neue Bedienelemente werden ausschließlich unter **Scene → Virtuelle Schalter** eingerichtet.

Vorhandene Typen behalten ihr bisheriges Verhalten:

- **Taster:** Einschalten fordert einen Scene-Start an; der Taster springt auf Aus zurück. Das Rückspringen bestätigt die Bedienung, nicht den erfolgreichen Abschluss aller Aktionen. Den Ablauf zeigt das Scene-Protokoll.
- **Schalter:** Einschalten fordert einen Scene-Start an. Der Schalter bleibt eingeschaltet und behält seinen Zustand nach einem Neustart. Das Wiederherstellen dieses Zustands startet die Scene nicht erneut. Ausschalten setzt nur den Auslöser zurück und erzeugt keine automatische Gegenaktion.
- **Beschattungsregler / Dimmer:** Experimentelle Prozentregler. Bei den gewünschten numerischen Aktionen **Reglerwert verwenden** auswählen. Ein automatisch gestarteter Ablauf verwendet weiterhin den dort eingetragenen festen Wert.

Für eine Scene, die ausschließlich über Apple Home startet, die Startbedingung **Über Apple Home auslösen** auswählen. Bereits eingerichtete Startbedingungen, Betriebsart und Zeitfenster gelten weiter. Ein HomeKit-Bedienelement umgeht keine fehlenden Sensordaten oder Gerätesperren.

Die vorhandene dauerhafte Kennung entsteht aus der Scene-ID. Die Scene-ID beibehalten, damit Apple Home das Bedienelement wiedererkennt. Es erfolgt keine automatische Übertragung auf die neuen virtuellen Zubehörgruppen, da diese andere HomeKit-Kennungen verwenden.

Mit **Bisheriges Bedienelement entfernen** lässt sich die alte Einzelsteuerung ausdrücklich entfernen. Nach Speichern und Bridge-Neustart verschwindet sie aus Apple Home. Eine weiterhin manuell gestartete Scene benötigt eine neue zugeordnete Steuerung; Aktionen mit **Reglerwert verwenden** benötigen eine passende Prozentwert-Belegung. Fehlt diese, bleibt die Konfiguration sichtbar ungültig und muss vor dem Speichern korrigiert werden. Entfernen erzeugt keine neue Kachel und verändert keine anderen Zuordnungen.

Der konfigurierte Mindestabstand gilt für automatische Auslösungen. Eine bewusste HomeKit-Betätigung kann nach einem abgeschlossenen Ablauf erneut auslösen. Laufende Scenen und die gemeinsame Aktionsbegrenzung verhindern parallele oder übermäßige Ausführungen.

Eine manuell ausgelöste Scene erzeugt keine automatische Rücksetzung auf frühere Gerätewerte. Die vorhandene Rücksetzungsoption betrifft weiterhin die bedingten automatischen Abläufe.

## Regler zunächst testen

Die Regler sind zusätzlich zu Schalter und Taster vorgesehen. Apple Home bestimmt Darstellung und Farben anhand des Gerätetyps. Ein gewählter Zielwert ist keine Bestätigung der tatsächlichen Helligkeit oder Behangposition. Ein schneller Wechsel des Reglers soll nicht mehrere parallele Scenen starten; Gerätebefehle werden nach einem Fehler nicht automatisch wiederholt.

Beim Dimmer fordert **Ein** den letzten Sollwert an (anfangs 100 %), **Aus** den Sollwert 0 %. Beim Beschattungsregler kann eine eindeutige Istposition nur aus tatsächlichen, aktuellen Rückmeldungen der zugeordneten Beschattungen entstehen. Fehlen diese Rückmeldungen oder weichen die Positionen voneinander ab, ist die gemeinsame Position unbekannt.

Für das Update einer bestehenden Installation siehe [Installation](INSTALLATION.md).

## Gerätetest

Zunächst zwei Taster und zwei Schalter in einem Zubehör mit einfachen, eindeutig erkennbaren Ziel-Scenes testen. Namen, Kanalzuordnung, Taster-Rückstellung und genau einen protokollierten Start prüfen. Danach beim Schalter Ein/Aus, erneutes Einschalten und einen Bridge-Neustart prüfen. Erst anschließend Regler, Istwertquellen und besondere Profile ergänzen. Ob Bedienelemente und Kachelgruppen in der tatsächlichen Apple-Home-App wie gewünscht bedienbar sind, muss am iPhone getestet werden; automatisierte HAP- und Browser-Tests ersetzen diesen Gerätetest nicht.

## Downgrade auf 2.0.1

Neue Scene-Bedienelemente vor einem Downgrade entfernen und die gesicherte ursprüngliche Konfiguration verwenden. Die veröffentlichte Version 2.0.1 kennt die neuen manuellen Auslöser und Reglerwerte nicht.

```bash
npm install --prefix /var/lib/homebridge homebridge-shelly-zepra@2.0.1
```
