# Änderungen

Versionierung nach `MAJOR.MINOR.PATCH`. Neue Version setzen: `node scripts/set-version.mjs 0.3.0`
(ändert `package.json`, `www/version.js` und die Android-Version zugleich), dann hier eintragen, committen
und mit `git tag v0.3.0 && git push --tags` markieren – das erzeugt ein GitHub-Release mit der APK.

## 0.41.9
- Bose: Die Anzeige blieb stehen, wenn die Abfrage der Boxen länger als 1,5 Sekunden dauerte, zum Beispiel weil eine eingetragene Box nicht erreichbar war. Die App startete die Abfrage dann immer wieder neu und verwarf die laufende (seit 0.40.5). Jetzt wartet sie, bis die laufende fertig ist.

## 0.41.8
- Bluetooth koppeln: Die Tastatur bleibt jetzt auch angemeldet, wenn die App beim Koppeln nicht vorn ist (Kopplungsdialog, Bluetooth-Einstellungen). Vorher meldete Android sie ab, und der Fernseher lernte das Handy nur als Telefon kennen. Passiert das doch, sagt die App es und bittet, neu zu koppeln.

## 0.41.7
- Einstellungen → Google TV: Fernbedienung (WLAN) und Buchstaben-Tastatur (Bluetooth) stehen jetzt in zwei getrennten Kästen, jede Taste nennt ihre Verbindung, und der Stand von Bluetooth wird angezeigt.
- Bluetooth-Tastatur: Beim Koppeln verbindet sich nicht mehr das Handy, sondern es wartet auf den Fernseher. Viele Android-Fernseher lehnen eine Tastatur sonst ab und trennen sofort.

## 0.41.6
- Bluetooth-Tastatur: „Verbunden“ gilt erst, wenn die Verbindung auch hält. Trennt der Fernseher gleich wieder, versucht die App es mehrmals und meldet das eigens. Geht die Verbindung beim Tippen verloren, baut die App sie neu auf und tippt weiter.
- Beim schnellen Zurückkehren in die App konnte Android die neue Anmeldung der Tastatur gleich wieder löschen; die App wartet jetzt kurz.

## 0.41.5
- Bluetooth-Tastatur: neue Taste „Verbinden“ für den schon gekoppelten Fernseher; „Koppeln“ löst eine bestehende Verbindung nicht mehr. Nach einem Abbruch versucht die App es selbst erneut, und im Google-TV-Reiter verbindet sie sich beim Öffnen.
- Die App meldet die Tastatur beim Verlassen sauber ab und wartet damit vor dem erneuten Anmelden.

## 0.41.4
- Neu, als Versuch: Das Handy meldet sich am Fernseher als Bluetooth-Tastatur an (Einstellungen → Google TV → „Bluetooth-Tastatur“, ab Android 9). Gedacht für YouTube, Netflix und ARD, die über WLAN keine Buchstaben annehmen.
- Die Testtasten aus 0.41.2 und 0.41.3 sind wieder entfernt.

## 0.41.3
- „Text testen“ probiert neue Wege für YouTube, Netflix und ARD: neu verbinden bei offenem Feld, Eingabefeld anfordern, Buchstaben- und Zifferntaste. Danach erscheint die Diagnose von selbst; der Test dauert etwa 10 Sekunden.
- Neue Testtaste „YouTube-Suche per Link“: öffnet in YouTube die Suchergebnisse zu einem festen Suchwort, ohne Eingabefeld.

## 0.41.2
- Tastatur in YouTube: Der Text geht auch dann raus, wenn der Fernseher kein offenes Feld meldet (YouTube tut das nicht). Die Meldung „kein offenes Eingabefeld“ entfällt.
- Löschen läuft jetzt über das Eingabefeld des Fernsehers. Wird der Text dadurch nicht kürzer, nimmt die App die Rücktaste.
- Einstellungen → Google TV → „Tastatur testen“: probiert mehrere Wege für Text und Löschen nacheinander; am Fernseher ist abzulesen, welche ankommen.

## 0.41.1
- Google TV, Tasten: Jeder Druck geht jetzt in einem Stück und sofort raus, die Verbindung steht schon beim Öffnen des Reiters, und eine tote Verbindung wird erkannt und erneuert. Die App friert nicht mehr ein, wenn der Fernseher nicht antwortet, und schnelles Tippen verschluckt keine Tasten.
- Tastatur: Text geht an das Eingabefeld, das der Fernseher als aktiv meldet. Vorher nahm die App teils veraltete Feldnummern; der Fernseher verwarf den Text dann ohne Meldung.
- Der „Tasten-Modus“ entfällt samt Haken: Er blieb auch für YouTube und Netflix eingeschaltet.
- Tastatur-Diagnose zeigt zusätzlich die App im Vordergrund und die aktuellen Zähler.

## 0.41.0
- Home Assistant: optional weitere Seiten (Einstellungen → Home Assistant → „Weitere Seiten“), je mit Name und Pfad wie `/lovelace/heizung` oder ganzer Adresse. Umgeschaltet wird mit Tasten über dem Dashboard; die zuletzt gewählte Seite bleibt gemerkt. Ohne weitere Seiten bleibt alles wie bisher. Teil von Export/Import.
- Zurück-Taste bleibt innerhalb der gewählten Seite.

## 0.40.5
Durchsicht des ganzen Quelltexts (Sicherheit, Leistung, Aufgeräumtheit).
- Gruppen-Lautstärke: Befehle überholen sich nicht mehr, und die App liest die Ziel- statt der noch nachlaufenden Ist-Lautstärke. − macht nicht mehr lauter, der Regler springt nicht zurück.
- Stereopaar: Lautstärke ändern fasst die Balance nicht mehr an (sie konnte dabei auf die Mitte gesetzt werden).
- Gehaltene Lautstärketaste läuft bei Gruppen durch, höchstens etwa vier Schritte je Sekunde.
- Boxen werden nur noch im Bose-Reiter abgefragt und nur bei Änderungen neu gezeichnet; das Home-Assistant-Dashboard ruht im Hintergrund.
- Zurück-Taste schließt auch nach der Rückkehr aus dem Hintergrund wieder zuerst Fenster (Android 12+).
- Home Assistant: eingebettete Webseiten bleiben im Dashboard; ein Absturz der Ansicht beendet nicht mehr die App.
- Tasten-Modus: Löschen eines nicht sendbaren Zeichens löscht auf dem Fernseher nichts mehr.
- Sicherheit: APK nicht mehr debugfähig, Tastatur-Diagnose zeigt getippten Text nur als Sternchen, zwischengespeicherte Sicherungen und Schlüssel werden gelöscht.
- Kopplung sichern/einspielen funktioniert auch unter Android 6 und 7.

## 0.40.4
- Tasten-Modus: Tasten werden als normaler Kurzdruck gesendet (vorher als langer Druck, den Jellyfin ignorierte); Löschen ebenso.
- Tastatur-Vorschau: Schreibmarke bleibt am Ende, der Text erscheint nicht mehr rückwärts.

## 0.40.3
- Tastatur: neuer „Tasten-Modus" (Einstellungen → Google TV) für Apps wie Jellyfin, die dem Fernseher kein Eingabefeld melden. Zeichen werden als Tastendrücke gesendet (Buchstaben, Ziffern, Leerzeichen; Umlaute als Grundbuchstabe), Löschen und Enter wie bisher.

## 0.40.2
- Gruppen ohne Stereopaar: Gesamtlautstärke und Balance werden jetzt umkehrbar aus den Boxen zurückgelesen (gleiche Rechnung wie beim Senden) und nach dem Senden nicht mehr neu geschätzt. Vorher las die App die lautere Box als Gesamtlautstärke, wodurch − die Box lauter machen und die Balance springen konnte.

## 0.40.1
- Gruppen-Lautstärke (Stereo/Gruppen): Der Regler wird bei −/+ und den Lautstärketasten sofort nachgeführt; vorher rechnete jeder Druck vom alten Stand, wodurch die Richtung nicht immer stimmte.
- Rücktaste am Fernseher wird wie auf einer Tastatur gedrückt und losgelassen (Versuch, ungetestet).
- Einstellungen → Google TV: „Tastatur-Diagnose anzeigen“ zeigt die letzten Texteingabe-Nachrichten des Fernsehers zur Fehlersuche.

## 0.40.0
- Lautstärketasten des Handys regeln die aufgeklappte Box bzw. Gruppe (Schritt 3 wie −/+; gehalten wiederholt sich). Gilt nur bei geöffneter App im Bose-Reiter; ist keine Box aufgeklappt oder sind die Einstellungen offen, bleibt die Handylautstärke.
- Beschriftung der Tasten „An“ und „Aus“ jetzt fett.

## 0.39.0
- Update-Prüfung läuft beim Start still im Hintergrund; gibt es eine neuere Version, erscheint oben eine grüne Leiste, die direkt die APK lädt.
- Gehaltene Taste wiederholt sich, erst langsam, dann schneller: Pfeiltasten am Fernseher und Lautstärke −/+ der Boxen und Gruppen (kurzes Antippen wie bisher einmal).

## 0.38.0
- „An“ und „Aus“: Ist der Zustand erreicht (Steckdose an bzw. aus), wird die Taste ausgefüllt – „An“ grün, „Aus“ rot mit weißer Schrift – und gesperrt. Während eine Folge läuft, bleibt sie zum Abbrechen bedienbar.
- Update-Prüfung in den Einstellungen („Nach Update suchen“): vergleicht mit dem neuesten GitHub-Release; bei einer neueren Version lädt die Taste direkt die APK herunter.

## 0.37.0
- Google-TV-Reiter: Standby-, Strom- und Countdown-Taste ersetzt durch zwei Tasten „An“ und „Aus“. Jede führt zwei Aktionen nacheinander aus (Steckdose ein/aus, Fernseher einschalten/herunterfahren, keine) mit einstellbarer Pause dazwischen – Einstellungen → Google TV. Voreinstellung: An = Steckdose ein, 5 s, Fernseher einschalten; Aus = Fernseher herunterfahren, 10 s, Steckdose aus. Ein zweiter Druck in der Pause bricht ab. „An“ ist grün, solange die Steckdose an ist. Die Einstellung ist Teil von Export/Import.

## 0.36.3
- Tastatur: Der Fernseher fügt gesendeten Text an der Cursorstelle ein. Deshalb wird nur noch das Neue gesendet (vorher kamen bei schnellem Tippen Zeichen doppelt an); Löschen läuft als Rücktaste.

## 0.36.2
- Google-TV-Reiter mit Steckdose: Die große Ein/Aus-Taste ist ersetzt durch zwei Tasten – Standby (nur der Stick) und die Stromtaste. Die Stromtaste zeigt den Zustand der Steckdose (grün = an) und schaltet sie um: an → sofort aus, aus → an. Die Option „zusätzlich getrennte Tasten“ und der Countdown-Ausschalter entfallen.
- Tastatur: Die Meldung „kein offenes Eingabefeld“ erscheint nicht mehr, wenn der Fernseher die Texteingabe kennt.

## 0.36.1
- Tastatur: Der Text wird auch gesendet, wenn der Fernseher noch keine Feldnummer gemeldet hat (er meldet beim Verbinden nur die Texteingabe-Fähigkeit); Feldnummern werden bei jeder Meldung aktualisiert.

## 0.36.0
- Tastatur: Text geht nur noch über den Texteingabe-Kanal des Fernsehers (wie die Google-TV-App), keine Tastendrücke mehr – die haben in YouTube andere Aktionen ausgelöst. Beim Antippen der Tastatur wird das Eingabefeld geprüft (bei Bedarf neu verbunden); fehlt es, erscheint eine Meldung mit den Nummern der Fernseher-Nachrichten zur Diagnose. Das Feld muss am Fernseher offen sein (OK auf das Suchfeld, bis die Bildschirmtastatur erscheint).
- Kurzes Antippen-Feedback (Vibration) bei allen Tasten; nicht bei Reglern und Eingabefeldern.

## 0.35.0
- Die Chromecast-Lautsprecher-Funktion ist entfernt (Reiter, Einstellungen, Suche, Steuerung, zugehöriger Code und Tests). Es bleiben die Reiter Bose SoundTouch, Google TV und Home Assistant. Gespeicherte Lautsprecherlisten werden nicht mehr verwendet und nicht mehr gesichert; alte Sicherungen lassen sich weiter importieren.

## 0.34.0
- Virtuelle Balance (Gruppen ohne Stereopaar): Die abgewandte Seite wird weiter leiser, die zugewandte Seite wird jetzt – soweit bis zum „Max“ der Box Spielraum ist – etwas lauter (bis +50 % bei voller Balance). So lässt sich die Gesamtlautstärke bis 100 einstellen, ohne Platz für die Balance zu reservieren.
- „Max“ einer neuen Box ist jetzt 100 (vorher 70). Bestehende Boxen behalten ihren Wert; in den Einstellungen auf 100 setzen.

## 0.33.1
- Tastatur (Google TV): Texte aus a–z, 0–9, Leerzeichen, Punkt und Minus werden immer Taste für Taste gesendet wie von einer Tastatur-Fernbedienung, auch wenn der Fernseher ein (veraltetes) Eingabefeld meldet. Umlaute und Sonderzeichen gehen weiter als ganzer Text in ein offenes Feld.
- Chromecast-Lautsprecher: Übernimmt ein Lautsprecher die eingestellte Lautstärke nicht (z. B. bei aktivem AUX-Eingang), erscheint jetzt eine Meldung statt stillem Zurückspringen. Meldet er eine feste Lautstärke, wird der Regler gesperrt.

## 0.33.0
- Optional (Einstellungen → Google TV → Steckdose: „Zusätzlich getrennte Tasten“): zwei weitere Tasten im Google-TV-Reiter, „Standby“ (nur der Stick) und „Strom aus“ (Steckdose sofort aus, bricht einen laufenden Countdown ab). Die grüne Taste bleibt unverändert: einschalten bzw. Stick herunterfahren und nach 20 Sekunden Strom aus.

## 0.32.3
- Tastatur (Google TV): Die Such-Taste aus 0.32.0 öffnete bei manchen Sticks die Spracheingabe und ist wieder entfernt. Meldet der Fernseher kein Eingabefeld (z. B. YouTube-Suche), tippt die App stattdessen Taste für Taste wie eine Tastatur-Fernbedienung (a–z, 0–9, Leerzeichen, Punkt, Minus; Löschen wird mitgesendet). Das Suchfeld muss am Fernseher markiert sein.

## 0.32.2
- Import der Einstellungen: Eine Sicherung mit gesetzter Steckdose wurde komplett abgelehnt („keine gültige Sicherung“), so dass nichts ankam. Behoben; unbrauchbare Einzeleinträge werden jetzt übersprungen, der Rest wird übernommen.
- Export: Unter den Tasten steht jetzt dauerhaft, wohin gespeichert wurde (Ordner „Downloads“ und Dateiname).

## 0.32.1
- Sicherung enthält jetzt auch die Kopplung mit dem Google TV (Schlüssel und Zertifikat): nach dem Import bleibt der Fernseher gekoppelt, kein neues Koppeln nötig. Außerdem wird die ältere Lautsprecherliste (Chromecast) mitgesichert.

## 0.32.0
- Einstellungen sichern: Exportieren legt jetzt direkt eine Datei im Ordner „Downloads“ ab (Android 9 und älter: Teilen-Menü); das Textfeld und das Kopieren entfallen. Importiert wird weiter aus der Datei.
- Tastatur (Google TV): Ist am Fernseher kein Eingabefeld offen, sendet die App die Such-Taste, damit sich das Suchfeld öffnet (z. B. bei YouTube), und wartet bis zu 2 Sekunden auf das Feld.

## 0.31.1
- Grüne Taste, Ausschalten: Der Stick wird jetzt mit der Power-Taste (wie die rote Taste der Fernbedienung, nur wenn er an ist) heruntergefahren statt mit der Schlaf-Taste, die er ignorierte. Schlägt das fehl, erscheint eine Meldung.

## 0.31.0
- Einstellungen sichern: Exportieren (Datei und Zwischenablage) und Importieren einer Sicherung mit allen Einstellungen (Boxen, Gruppen, Reiter, Fernseher, Steckdose, Home Assistant, Lautsprecher, Sprache). Die Datei enthält die Zugangstoken. Beim Import wird geprüft und die App neu geladen.

## 0.30.0
Erstes Release.
- Vier Reiter: Bose SoundTouch, Google TV, Chromecast-Lautsprecher und Home Assistant (Dashboard in der App, Seitenleiste und Kopfzeile ausgeblendet). Einstellungen in Reiter gegliedert.
- Steckdose über Home Assistant: Einschalten, Ausschalten mit 20-Sekunden-Countdown (Stick schläft zuerst).
- Quelltextprüfung: Link-Teilen an die App zeigte keine Bestätigung mehr (Variable überdeckte die Übersetzungsfunktion) – behoben.
- Quelltextprüfung: Mikrofon-Anfrage der Sprachsteuerung läuft jetzt im UI-Thread; das Home-Assistant-Fenster wird beim Beenden freigegeben.
- Ungenutzte Stile entfernt.

## 0.28.0
- Grüne Taste, Ausschalten: Erst bekommt der Stick „Schlafen“ (der Projektor geht über SIMPLINK/HDMI-CEC mit), die Taste zählt 20 Sekunden herunter, dann geht der Strom aus. Nochmal drücken während des Countdowns bricht ab. Einschalten unverändert.

## 0.27.2
- Steckdosen laden: Die Home-Assistant-Schnittstelle wird jetzt immer unter Schema, Host und Port angesprochen, auch wenn die eingetragene Adresse auf ein Dashboard zeigt (vorher kam die HTML-Seite statt der Steckdosenliste: „Unexpected token '<'“).

## 0.27.1
- Der JBL-Reiter heißt jetzt „Chromecast Lautsprecher“ (er steuert jedes Gerät mit Chromecast built-in, nichts JBL-Spezifisches); neues neutrales Symbol, Einstellungs-Unterreiter und Standardname „Chromecast“ angepasst. Gespeicherte Listen bleiben erhalten.

## 0.27.0
- Zusammenführung: Die Hauptlinie (Bose, Google TV, JBL, Home Assistant – vier Reiter) und der Zweig jbl-tab (0.24.0) sind wieder eine Linie. Der JBL-Reiter nutzt nun den getesteten Chromecast-Teil aus jbl-tab: Cover und Titel, Zurück/Play-Pause/Vor, Lautstärke, Stumm und „Beenden“ (stoppt die laufende App; einen Aus-Schalter gibt es im Protokoll nicht).
- Einstellungen → JBL: Lautsprecher suchen, per IP von Hand hinzufügen, umbenennen, entfernen. Die Lautsprecherliste aus 0.26.0 wird übernommen.
- Behoben: War beim Start der JBL-Reiter offen, konnte die Oberfläche beim Laden auf einen Fehler laufen (Reihenfolge der Initialisierung).
- Prüfung: `npm test` testet das Chromecast-Modul gegen einen simulierten Lautsprecher (TLS, Heartbeat, Lautstärke, Wiedergabe, Fehlerfälle); auch in der Build-Pipeline.

## 0.26.0
- JBL-Reiter (orangenes Lautsprecher-Symbol): Chromecast-Lautsprecher wie JBL Playlist direkt steuern – Lautstärke-Regler, Stumm, Zurück/Play-Pause/Vor, Anzeige des laufenden Titels bzw. der App. Einrichtung: Einstellungen → JBL → „Lautsprecher suchen“ (JBL-Geräte sind vorausgewählt). Der Reiter lässt sich wie die anderen ausblenden.

## 0.25.0
- Strom über Home Assistant: Die grüne Taste der Google-Fernbedienung schaltet eine Steckdose (z. B. Sonoff vor Projektor und Stick) ein und aus und zeigt den Zustand (grün gefüllt = an, grüner Umriss = aus, grau = unbekannt). Einrichtung: Einstellungen → Home Assistant → Zugangstoken; Einstellungen → Google TV → „Steckdosen laden" und Steckdose wählen. Ist eine Steckdose gewählt, ersetzt sie die rote Aus-Taste.
- Weckruf an den Projektor und Projektor-Suche entfernt (Projektor wacht im Standby nicht per Netzwerk auf).

## 0.24.1
- Suchbereich automatisch: Ist er leer, nimmt die App die ersten drei Zahlenblöcke eines schon bekannten Geräts (Fernseher, Boxen) und trägt sie beim Öffnen der Einstellungen ein; sonst das Netz des Handys.

## 0.24.0
- Home-Assistant-Reiter und Einstellungen mit Unterreitern (bisher nur auf dem Zweig ha-tab als 0.22.0/0.22.1) in die Hauptlinie übernommen, zusammen mit allem aus 0.21.4–0.23.0. Die Projektor-Einstellungen stehen im Unterreiter Google TV.
### ha-tab 0.22.1
- Home-Assistant-Reiter: Seitenleiste und obere Leiste werden ausgeblendet, sodass nur das Dashboard zu sehen ist. Einstellungen → Home Assistant → „Leiste und Seitenleiste ausblenden" (standardmäßig an). Zum Bearbeiten des Dashboards die Option ausschalten oder im Browser arbeiten.

### ha-tab 0.22.0
- Dritter Reiter „Home Assistant" (rundes blaues Symbol mit dem Haus-Zeichen aus dem Material-Design-Icon-Satz): Das Dashboard von Home Assistant erscheint in der App, ohne Frame-Sperre und angemeldet bleibend. Adresse unter Einstellungen → Home Assistant (http:// oder https:// mit Port).
- Zurück-Taste geht zuerst im Dashboard zurück. Links auf andere Rechner öffnen im Browser des Handys. Bei Fehler zeigt das Dashboard die Meldung mit Neu-laden-Pfeil.
- Einstellungen: „Reiter anzeigen" mit drei Reitern einzeln ein-/ausblendbar.
- Einstellungen in Unterreiter geteilt (Bose, Google TV, Home Assistant) mit denselben runden Symbolen wie die Hauptansicht; beim Öffnen steht der Reiter der aktuellen Hauptansicht vorn. Sprache und „Reiter anzeigen" bleiben oben für alle.

## 0.23.0
- „Projektor suchen": findet LG-webOS-Geräte im Heimnetz (Steuerschnittstelle Port 3000/3001), meldet sich an (Anfrage am Projektor bestätigen) und trägt die MAC-Adresse automatisch ein.

## 0.22.0
- Projektor ein: In den Einstellungen die MAC-Adresse des Projektors eintragen, dann erscheint eine grüne Ein-Taste. Sie schickt fünf Weckrufe (Wake-on-LAN); der Projektor weckt den Stick über HDMI-CEC (SIMPLINK) mit.

## 0.21.4
- Texteingabe neu: Tastatur-Taste öffnet die Handy-Tastatur, der Text steht in der Taste und erscheint live im Eingabefeld des Fernsehers. Enter schickt ab. Meldet der Fernseher kein Eingabefeld, sagt die App das und tippt beim Senden ersatzweise Taste für Taste.
- Fernbedienung nutzt genau die Bildschirmhöhe, ohne Scrollen.
- QK: Beenden der Sprachsuche blockierte bis zu 3 Sekunden (Sperre zwischen Aufnahme und Brücke) - behoben.

## 0.21.3
- Sprachsuche: Das Mikrofon des Handys wird an den Fernseher gestreamt (Android fragt einmal nach der Mikrofon-Berechtigung). Erster Druck startet, zweiter beendet, nach 20 Sekunden endet es von selbst.
- Neben Play: Taste Zurück und Taste Vor. Kurz = Titel springen, lang = Zurück-/Vorspulen, solange gehalten.
- Einstellungen: Reiter (Bose, Google TV) einzeln ein-/ausblenden. Ist nur einer sichtbar, entfällt die Symbolreihe.

## 0.21.2
- Texteingabe: Absenden per Formular, damit Enter mit jeder Handy-Tastatur funktioniert (manche melden Enter nicht als Taste).
- Fernbedienung füllt die Bildschirmhöhe; Symbole statt Text: Aus (Kreis mit Strich), Mikrofon (Sprachsuche), Haus (Home), Pfeil (Zurück), Menü (drei Striche), Play/Pause. Die Ein-Taste entfällt.

## 0.21.1
- Texteingabe neu: Der Text wird über die Eingabemethode des Fernsehers eingefügt (wie in der Google-TV-App), nicht mehr als einzelne Tastendrücke. Umlaute und Sonderzeichen gehen jetzt. Enter am Handy schickt den Text und drückt dann Enter am Fernseher.
- Sprachsuche als kleine Taste neben dem Textfeld.
- Programmstarter (Jellyfin, YouTube, Netflix, Prime Video) entfernt.

## 0.21.0
- Suche neu: Eine Taste „Suche" (Tastencode SEARCH) springt in die Suche der gerade offenen App. Darunter ein Textfeld: am Handy tippen, Enter schickt den Text in das markierte Feld des Fernsehers und drückt dort Enter. Die Anbieter-Suchtasten entfallen.
- Ein: schickt immer zuerst einen Weckruf (Wake-on-LAN, jetzt auch an die Netz-Broadcast-Adresse), dann WAKEUP; war der Stick im Standby, zusätzlich die Power-Taste.

## 0.20.3
- Lauter, Leiser und Stumm entfernt; ⏻-Symbole an Ein/Aus entfernt.
- Ein/Aus und Funktionsmaske wieder wie in 0.20.1 (Aus funktionierte dort).
- Tastenbeschriftung wird bei langem Druck nicht mehr markiert.

## 0.20.2
- Funktionsmeldung wie die Referenzbibliothek (622): Lautstärke, Stumm und Power werden so zuverlässiger angenommen.
- Ein = WAKEUP, Aus = SLEEP (statt Umschalten nach Zustandsabfrage); wirkt auch, wenn der Stick wach, der Fernseher aber aus ist.
- Jellyfin startet über einen Intent-Link statt Play-Store-Link.

## 0.20.1
- Suche je Anbieter: Suchbegriff am Handy eintippen, dann „YouTube", „Netflix" oder „Prime Video" öffnet direkt die Suchergebnisse in der jeweiligen App (Enter startet YouTube).
- „In Eingabefeld des Fernsehers tippen" sendet den Text als Tastendrücke an das Feld, das auf dem Fernseher gerade Fokus hat (Umlaute werden zu ae/oe/ue, Sonderzeichen übersprungen).

## 0.20.0
- Reiter: Die Fernbedienungen liegen in runden Symbolen unter dem Titel. Bose = schwarzer Kreis mit weißem B, Google TV = schwarzes g im vierfarbigen Kreis. Der gewählte Reiter wird gemerkt.
- Fernseher automatisch finden: Einstellungen → „Fernseher suchen" (oder „Koppeln"/„Verbindung testen" ohne IP) durchsucht das Heimnetz nach Google-TV-Geräten und liest Name und MAC-Adresse.
- Ein und Aus sind getrennte Tasten. Die App fragt den Zustand des Fernsehers ab und drückt die Power-Taste nur, wenn er noch nicht im gewünschten Zustand ist. Antwortet der Stick im Standby gar nicht, schickt „Ein" einen Weckruf (Wake-on-LAN) an die gemerkte MAC-Adresse.
- Stumm sendet jetzt KEYCODE_MUTE (91, wie die Referenz-Bibliothek) statt VOLUME_MUTE (164).
- Apps: Jellyfin steht an erster Stelle, Disney+ entfällt.

## 0.19.0
- Google TV direkt steuern, ohne etwas auf dem Fernseher zu installieren: Die App spricht den Fernseher wie die Google-TV-App auf dem Handy an (Android-TV-Fernbedienungsprotokoll, Port 6467/6466). Einstellungen → „Fernseher (Google TV)": IP eintragen, „Koppeln", den Code vom Fernseher eingeben. Danach erscheint in der Hauptansicht die Karte „Fernseher" mit Ein/Aus, Lautstärke, Stumm, Play/Pause, Steuerkreuz, Zurück/Home/Menü und Apps (YouTube, Netflix, Disney+, Prime Video).
- Die Handy-Identität (selbst signiertes Zertifikat) wird beim ersten Koppeln im privaten App-Ordner angelegt. Nur Heimnetz-Adressen sind erlaubt.
- Die TV-Oberfläche aus 0.18 (App auf dem Fernseher selbst) bleibt erhalten, wird aber nicht gebraucht.

## 0.18.1
- Zurück-Taste schließt zuerst Unterfenster (Einstellungen, aufgeklappte Bereiche) und verlässt erst dann die App. Gilt auf Handy und Fernseher.
- Fernseher: OK in einem Textfeld öffnet die Tastatur (auch die Handy-Tastatur der Google-TV-App) und schickt das Einstellungsformular nicht mehr ab.

## 0.18.0
- Google TV / Android TV: Die App erscheint in der Programmübersicht (mit Banner), braucht keinen Touchscreen und lässt sich mit der Fernbedienung bedienen. Dieselbe APK läuft auf Handy und Fernseher.
- Auf dem Fernseher: sichtbarer orangener Fokusrahmen, größere Schrift, Rand für Überscan, Gruppen in zwei Spalten. Sendertaste: OK kurz = abspielen, OK gehalten = Laufendes speichern.
- Neuer Test `test/tv.test.mjs` sichert die Manifest-Einträge ab.

## 0.17.2
- Statt des Lautstärke-Ausgleichs aus 0.17.1: eigenes Max je Box für AUX und Bluetooth (Einstellungen unter jeder Box, leer = wie Max). Der Regler zeigt immer die echte Box-Lautstärke und reicht bei AUX/Bluetooth bis zu diesem Max (bis 100).

## 0.17.0
- Einstellungen: Box neu starten. Schickt `sys reboot` an die Diagnose-Shell der Box (Port 17000), mit Rückfrage. Dafür gibt es im Android-Teil eine kleine TCP-Brücke, die nur diesen einen Befehl und nur Heimnetz-Adressen zulässt.
- Stereopaar bilden und auflösen sind ein Knopf: orange = Paar besteht (Druck löst es auf), grau = kein Paar (Druck bildet es).

## 0.16.10
- AUX bei Gruppen: Die Auswahl von AUX wird auf jeder Box erzwungen. Eine Folge-Box in einer Zone meldet die Quelle des Masters (AUX), ohne selbst auf AUX zu stehen; die App hatte das Wählen dann übersprungen.
- Folge-Boxen, deren Zone nur den Master meldet, entlassen sich jetzt selbst. Nach dem Auflösen wird geprüft, ob noch eine Zone besteht; sonst kommt eine Fehlermeldung.
- Die Diagnose zeigt je Box auch `/getZone` und `/getGroup`.

## 0.16.9
- AUX löst Gruppierungen auf: Wechselt eine Box (oder eine ganze Gruppe) auf AUX, wird eine Zone aufgelöst und ein Stereopaar aufgehoben. Jede Box nutzt ihren eigenen AUX-Eingang, damit nichts asynchron läuft.
- Stereopaar: statt AUX/BT/Aus nur noch ein Ein/Aus-Knopf mit Symbol (grau = aus, orange = an).
- Spielt eine Gruppe, zeigen die Einzelboxen darin keinen Titel und kein Cover mehr, sondern eine orange Note ♪ nach dem Namen.
- Umziehen: Die Ziel-Box wird schon geweckt, sobald Umziehen aufgeklappt oder das Ziel gewählt wird (nur wenn die Quelle spielt).

## 0.16.8
- Umziehen mit Music Assistant: `player_queues/transfer` wartet bis zu 30 s (vorher 8 s). Laut Diagnose lief der Umzug trotz „timeout"-Meldung durch; die App brach ab und schaltete die Quell-Box nicht aus. Ein Timeout gilt jetzt nicht mehr als Fehler, die App prüft danach, ob es auf der Ziel-Box läuft.
- Nach dem Aufwecken wartet die App bis zu 15 s, bis Music Assistant die Ziel-Box wieder als Player sieht (vorher 8 s).

## 0.16.7
- Diagnose beim Umziehen: zeigt, ob der Umzug über Music Assistant oder als Box-Kopie lief (die Kopie hängt am Stream der Quell-Box), und die Zonengröße von Quelle und Ziel vorher/nachher.

## 0.16.6
- Umziehen mit Music Assistant: Läuft die Musik auf der Ziel-Box nach der Übertragung nicht an (frisch geweckte Box, Quelle „INVALID_SOURCE"), startet die App sie bis zu zweimal neu (`player_queues/resume`). Klappt es nicht, wird die Musik auf die Quelle zurückgelegt, statt verloren zu gehen. Nach dem Wecken der Ziel-Box 2 s Pause.
- Die Diagnose behält die letzten 20 statt 8 Einträge, damit ein Umzug nicht von späteren Tasten verdrängt wird.

## 0.16.5
- Play nach Pause über Music Assistant geht gleich per `player_queues/resume`. Die Diagnose zeigte: `play_pause` meldet bei den UPnP-Boxen „ok", setzt aber nicht fort; die Wartezeit war verschenkt. `play_pause` bleibt als Rückfall, falls resume fehlschlägt.
- Die Diagnose zeigt bei den Schritten jetzt die Dauer in Millisekunden.

## 0.16.4
- Play nach Pause über Music Assistant: Laut MA-Quelltext wartet `play_pause` bis zu 5 s auf die Bestätigung der Box, die App brach nach 4 s ab und kam nie zum Nachhelfen. Jetzt 8 s Wartezeit, ein Fehler dort bricht nicht mehr ab, danach `player_queues/resume`. Der nicht belegte Befehl `player_queues/play` ist raus.

## 0.16.3
- Umziehen bei laufendem Music Assistant: MA überträgt die Warteschlange selbst auf die Ziel-Box (`player_queues/transfer`), statt die Box-Quelle zu kopieren. Auch wenn die Quell-Box dabei als „aus“ gemeldet wird.
- Die Diagnose zeigt unter „Letzte Player-Tasten“ jetzt auch die letzten Umzüge mit Schritten.

## 0.16.2
- Diagnose zeigt jetzt die letzten Player-Tasten: ob die Taste an Music Assistant oder an die Box ging, warum (Quelle, Titel, Zustand der MA-Warteschlange) und was MA geantwortet hat. Für die Suche, warum Weiterspielen/Weiter/Zurück bei Music Assistant nicht sauber laufen.

## 0.16.1
- **Weiterspielen nach Pause über Music Assistant:** Pause ging, Weiterspielen nicht. Zwei mögliche Ursachen sind behoben: (1) Über AirPlay meldet die Box im Pausenzustand oft keinen Titel; dann galt Music Assistant nicht mehr als Quelle und die Taste ging an die Box. Jetzt gilt die MA-Warteschlange, solange sie läuft oder pausiert und kein anderer Titel gemeldet wird. (2) `play_pause` setzt bei manchen Playern nicht fort: die App prüft nach und schickt dann `play`, danach `resume`. Nicht an echter Hardware geprüft.
- MIT-Lizenz (`LICENSE`).

## 0.16.0
- **Zwei Sprachen:** Deutsch und Englisch. Standard folgt der Systemsprache des Geräts (andere Sprachen → Englisch); umschaltbar unter ⚙ Einstellungen → Sprache, wirkt sofort. Alle Texte stehen in `www/i18n.js`; ein Test prüft, dass beide Sprachen vollständig sind.
- **Keine Vorgaben mehr:** keine voreingetragenen Boxen und keine Standardgruppe; Platzhalter-Adressen sind neutral (192.168.1.x). Der alte Server-Ordner `server/` (Version 0.1) ist entfernt. Die Übernahme der Version-0.2-Einstellungen entfällt.
- Neuer Test `test/hygiene.test.mjs` bricht ab, wenn Persönliches (Namen, eigene Heimnetz-Adressen, Schlüssel) in versionierten Dateien steht; CI führt ihn und den Übersetzungstest aus.
- Quelltextprüfung (QK): Android-Cloud-Backup abgeschaltet (der Music-Assistant-Token läge sonst im Backup); pro Aktualisierung wird jede Box nur noch einmal abgefragt (vorher zweimal, wenn Music Assistant eingerichtet war). Speicherschlüssel heißen jetzt `finglongerer.*`.
- README zweisprachig.

## 0.15.1
- App-ID geändert auf `de.krichel.finglongerer` (Android-Paket, Namespace, Capacitor). Das ist eine neue App neben der alten: die alte Installation (`de.krichel.steasyremote`) deinstallieren und neu einrichten, Boxen und Einstellungen neu eintragen. Repository heißt jetzt `Finglongerer`.

## 0.15.0
- App heißt jetzt **Finglongerer** (Name unter dem Icon, Titel, Kopfzeile, APK-Dateiname `Finglongerer-<Version>.apk`). Die App-ID bleibt, Updates laufen weiter über die alte Installation.

## 0.14.1
- Music Assistant streamt zu den Boxen per AirPlay (Diagnose: Quelle `AIRPLAY`, Cover von der Box). Bisher galt AirPlay nie als MA, daher gingen Weiter/Zurück/Pause trotzdem an die Box. Jetzt gilt MA bei AirPlay als aktiv, wenn der Titel der Box zum Titel der MA-Warteschlange passt; AirPlay vom Handy mit anderem Titel bleibt bei den Box-Tasten.

## 0.14.0
- Alle Angaben zum laufenden Titel stehen mehrzeilig untereinander (Titel, Interpret(en), Album, Sender), nichts wird mehr abgeschnitten. Bei Music Assistant werden alle Interpreten gezeigt.
- Cover: links neben dem Text, aus dem `<art>`-Feld der Box (kam im Test von der Jellyfin-DLNA-Wiedergabe) bzw. bei MA aus dem Bild des Titels. Fehlt oder scheitert das Bild, entfällt es still.
- Music Assistant gilt nur noch als „aktiv", wenn die Stream-Adresse der Box auf den MA-Server (Port 8095/8097) zeigt. Spielt die Box direkt von Jellyfin-DLNA (Port 8096, gleiche IP wie MA), gehen die Tasten wieder an die Box, auch wenn eine alte MA-Warteschlange noch „pausiert" zeigt. Ohne IP in der Adresse entscheidet weiter die Quelle.
- Diagnose schwärzt `api_key=`/`token=` in den Texten (die MA-Antworten enthielten Jellyfin-Schlüssel).

## 0.13.1
- Einstellungen → Diagnose: „Antworten der Boxen zeigen" listet je Box die Rohantwort von `/now_playing` (Titel, Cover-Feld, Quelle) und, wenn Music Assistant verbunden ist, den Warteschlangen-Eintrag des zugeordneten Players; „Kopieren" legt den Text in die Zwischenablage. Der MA-Token steht nie darin.

## 0.13.0
- Music Assistant steuert Weiter/Zurück/Play-Pause selbst: Spielt MA auf einer Box, gehen die Player-Tasten per `POST /api` (`player_queues/next`, `/previous`, `/play_pause`) an MA statt an die Box (deren Tasten melden dort „Invalid Source"; Fortsetzen ging nicht). Bei Gruppen zählt die Master-Box. Titel und Interpret in der Titelzeile kommen dann ebenfalls von MA.
- Einstellungen: neues Feld „Token" (langlebiger Token aus dem MA-Profil) und „Verbindung testen": zeigt je Box den zugeordneten MA-Player, den Zustand der Warteschlange und die Quelle der Box (als Diagnose).
- Ob MA „aktiv" ist, schätzt die App: MA-Warteschlange läuft/pausiert und die Box steht nicht auf AUX, Bluetooth, Radio, Spotify oder Standby (oder ihre Stream-Adresse zeigt auf den MA-Server). Ohne erreichbares MA bleibt alles wie in 0.12.0; ein nicht erreichbares MA bremst die Anzeige höchstens einmal je 15 s.
- Nicht verifiziert gegen ein echtes MA: Antwortformen von `players/all` und `player_queues/all` (tolerant gelesen) und ob `play_pause` das Fortsetzen auf der Box bewirkt.

## 0.12.0
- Music Assistant: Adresse in den Einstellungen (leer lassen = kein Knopf). „Music Assistant suchen" prüft im Heimnetz Port 8095 (`/info`, sonst Startseite); Handeingabe geht ebenfalls. Auf der Hauptseite öffnet „Music Assistant öffnen" dessen Weboberfläche im Browser (Login dort). Die Autoerkennung stützt sich auf `/info` ohne Anmeldung; ob MA das bei deiner Version so liefert, ist nicht verifiziert (Handeingabe bleibt der Ausweg). Direkte Steuerung über die MA-API ist noch nicht gebaut.

## 0.11.0
- Laufender Titel: unter dem Namen jeder Box/Gruppe steht „Interpret – Titel" (bei Radio der Sendername), bei Gruppen die Angabe der Master-Box. Quelle: `/now_playing` (`track`, `artist`, `stationName`).
- Player-Tasten (Zurück, Play/Pause, Weiter) oben im aufgeklappten Eintrag, gesendet als `PREV_TRACK`/`PLAY_PAUSE`/`NEXT_TRACK` an `/key`; bei Gruppen an die Master-Box. Bei Radio nur Play/Pause, bei AUX/Standby gar nicht. Ob die Box die Tasten bei jeder Quelle (Spotify, STR, MA) annimmt, ist nicht verifiziert.
- Umziehen bei laufender Musik (ganz unten im Eintrag): Ziel wählen, dann „Umziehen" (gleicher Inhalt per `/select` auf der Ziel-Box, erst wenn er dort läuft, gehen die Quell-Boxen aus; Titel beginnt vermutlich von vorn) oder „Dazunehmen" (Zone, Musik läuft ohne Pause weiter, Quelle bleibt Master). AUX und Bluetooth lassen sich nicht umziehen, nur dazunehmen. Spotify/MA/STR-Streams: ungetestet; übernimmt das Ziel die Quelle nicht, bleibt die Quelle an.

## 0.10.0
- App heißt jetzt **STEasy** (Name unter dem Icon, Titel, Kopfzeile, APK-Dateiname `STEasy-<Version>.apk`). Die App-ID bleibt, Updates laufen weiter über die alte Installation.
- Immer nur ein Eintrag (Box oder Gruppe) ist aufgeklappt; ein anderer öffnet, der vorherige schließt.
- Doppeltipp auf den Balanceregler setzt ihn in die Mitte.

## 0.9.0
- Stream-URL: ganz unten „Stream-URL abspielen" – Adresse eintragen, Box oder Gruppe wählen, Abspielen (`POST :8888/api/play` am STR-Agenten; die Box holt den Stream selbst). Bei Gruppen spielt die Master-Box, die anderen folgen per Zone.
- „Teilen" aus anderen Android-Apps: Text/Link an „Boxen" teilen füllt das Feld (Adresse wird aus dem Text gezogen); gespielt wird erst nach Auswahl des Ziels.

## 0.8.0
- Zweite Sender-Reihe heißt jetzt 7 bis 12, ist extra ausklappbar („Weitere Sender (7–12)") und zeigt nur belegte Slots mit Namen; ist sie leer, entfällt sie. Kann die App die Belegung nicht lesen, zeigt sie alle sechs.
- Hinweis „Lang drücken = Laufendes speichern" steht unter den Tasten 1–6.
- Erläuterungen zu Balance und Lautstärke entfallen (nur noch Zahl bzw. Regler); Ausklapp-Pfeile größer und heller.

## 0.7.0
- Langer Druck auf eine Sendertaste (1–6 und 1–6 · 2×) speichert, was gerade läuft (Radio, Spotify, Bibliothek/Jellyfin-Ordner über STR), nach Rückfrage auf diese Taste: `POST :8888/api/box/save-playing {"slot":N}`. Bei einer Gruppe zählt die Master-Box.

## 0.6.0
- Zweite Sender-Reihe (STR: Taste doppelt gedrückt, Slots 7–12): erscheint unter den Tasten 1–6 als „1 · 2×" … „6 · 2×", wenn der STR-Agent der Box (Port 8888, `/api/agent/version`) `presetRows: 2` meldet. Abgespielt wird über `POST /api/play/<slot>` am Agenten. Namen der Slots 7–12 werden noch nicht angezeigt (Lese-Schnittstelle unbekannt).

## 0.5.2
- Hauptseite aufgeräumt: Links/Rechts-Tausch wandert in die Einstellungen (Gruppen → „⇆ tauschen" bei Gruppen mit zwei Boxen), die Erläuterungen zur Balance und der Mitte-Knopf entfallen.

## 0.5.1
- Knappere Beschriftung: „AUX", „BT"; Quellenanzeige „Internetradio" statt „LOCAL_INTERNET_RADIO" (weitere Quellen mit lesbaren Namen).
- Die laufende Sendertaste (1–6) wird orange markiert (Abgleich der laufenden Quelle mit /presets, sobald die Senderliste geöffnet ist).

## 0.5.0
- Gruppen spielen jetzt synchron: AUX, Bluetooth und Sendertasten wirken auf die erste Box der Gruppe (Master), die übrigen Boxen werden als Multiroom-Zone (`/setZone`) angekoppelt und per `/getZone` geprüft.
- Gruppe „Aus": nacheinander (Master zuerst), damit eine Folge-Box nicht wieder geweckt wird.
- Stereopaare und Gruppen mit einer Box verhalten sich wie bisher.

## 0.4.0 – 2026-11-23
- Neu: Startseite zeigt Gruppen und Einzelboxen gleichrangig als zugeklappte Karten; Antippen klappt auf
- Neu: Sortieren (Knopf ⇅ oben): Reihenfolge ändern; Reihenfolge und aufgeklappte Karten werden gemerkt
- Neu: Bluetooth-Knopf (bei Gruppen und Einzelboxen)
- Neu: ausklappbar „Sender (Tasten 1–6)": drückt die Sendertasten 1–6 der Box (bei Gruppen an allen Boxen, im Stereopaar nur an der linken); zeigt die Namen, soweit die Box sie meldet
- Entfernt: Bereich „Erweitert" (Einzelboxen stehen jetzt gleichrangig auf der Startseite)

## 0.3.0 – 2026-11-23
- Neu: Startseite zeigt nur noch Gruppen. Beliebig viele Gruppen mit beliebig vielen Boxen (2er, 3er, 4er …), unter ⚙ Einstellungen → Gruppen anlegbar
- „Beide Boxen" ist jetzt eine normale Gruppe; Balance und Stereopaar gibt es bei Gruppen mit genau zwei Boxen
- Gruppenkarte: AUX an, Aus, Gesamtlautstärke (jede Box auf ihr eigenes Maximum begrenzt)
- Boxen-Verwaltung und Auto-Suche wandern in ⚙ Einstellungen; unter „Erweitert" (eingeklappt) stehen Ein/Aus und Lautstärke der einzelnen Boxen
- Optik: einfaches Orange statt Leuchtschrift (blinkt weiterhin beim Warten)
- Die Einstellungen aus 0.2 werden übernommen (die bisherige Gruppe wird zu „Beide Boxen")
- Entfernt: „Alle: AUX an/Aus" (dafür eine Gruppe mit allen Boxen anlegen)

## 0.2.1 – 2026-11-23
- Behoben: „App nicht installiert" beim Update – die APK wird jetzt bei jedem Build mit demselben Schlüssel signiert (einmalig muss die alte App deinstalliert werden)

## 0.2.0 – 2026-11-23
- Neu: Version unter ⚙ Einstellungen sichtbar
- Neu: Bereich „Erweitert" (eingeklappt, unten) mit der Box-Verwaltung
- Neu: automatische Suche nach Boxen im WLAN
- Neu: Gruppe (in den Einstellungen festlegbar) mit eigenem Knopf „AUX an"
- Neu: Knöpfe dunkelgrau; eingeschaltet = orange leuchtende Schrift, wartet auf die Box = blinkend
- Behoben: „AUX an" schaltete auf Bluetooth (jetzt direkte Auswahl von AUX)

## 0.1.0 – 2026-11-23
- Erste Version: AUX an/aus, Lautstärke, Gesamtlautstärke mit Balance (virtuell bzw. im Stereopaar echt), Stereopaar bilden/auflösen
