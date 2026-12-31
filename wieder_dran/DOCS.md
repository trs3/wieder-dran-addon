# Wieder dran! in Home Assistant OS

Die App läuft wie „Was essen wir?“ als eigener Dienst in Home Assistant OS, auch in einer HA-OS-VM auf Proxmox. Sie wird über einen eigenen Web-Port geöffnet und verwendet weiterhin das Haushaltspasswort. Dafür ist keine zusätzliche VM nötig. Ein reiner Home-Assistant-Container hat keinen App-Store; dort die vorhandene Docker-Compose-Installation aus der Projekt-README verwenden.

## Lokale Installation vom Mac

1. In einer bisherigen WiederDran-Installation unter **Verlauf → Einstellungen** eine JSON-Sicherung herunterladen.
2. `wieder-dran-homeassistant-1.1.3.zip` entpacken. Der enthaltene Ordner `wieder_dran` enthält direkt `config.json`, `Dockerfile`, `run.py`, `backend/`, `frontend/` und `scripts/`.
3. In Home Assistant die App **Samba share** installieren und konfigurieren. Im Mac-Finder mit `⌘K` zu `smb://homeassistant.local` oder zur IP der HA-VM verbinden.
4. Den vollständigen Ordner `wieder_dran` in die Freigabe **local_apps** kopieren (bei älteren Versionen **addons**). Es muss direkt `local_apps/wieder_dran/config.json` entstehen, ohne zusätzliche Ordnerebene.
5. In **Einstellungen → Apps → App installieren** (älter: **Add-ons → Add-on-Store**) im Menü **Nach Updates suchen** wählen und neu laden. Unter den lokalen Apps **Wieder dran! → Installieren** wählen.
6. Vor dem ersten Start in den App-Optionen `app_origin` und `app_password` setzen, siehe unten. Unter Netzwerk standardmäßig Host-Port **3001** für `8000/tcp` verwenden. „Was essen wir?“ auf Port 3000 bleibt unabhängig.
7. **Starten**, **Beim Booten starten** aktivieren und **Weboberfläche öffnen**. Beide iPhones verwenden die IP der HA-VM, nicht die Proxmox-IP. Installation und erster Build benötigen Internet, mehrere GB freien Speicher und ausreichend RAM; mindestens 2 GB sind für den Build ein sinnvoller Ausgangspunkt.

Die lokale Installation folgt der [offiziellen Home-Assistant-Anleitung](https://contributors.home-assistant.io/apps/first-app/). Das ZIP wird nicht direkt in den Store hochgeladen; der entpackte Ordner gehört in die lokale App-Freigabe.

## Konfiguration

Für den HTTP-Test im eigenen Heimnetz beispielsweise:

```yaml
app_password: "hier-ein-eigenes-langes-passwort-setzen"
app_origin: "http://192.168.1.20:3001"
cookie_secure: false
timezone: "Europe/Berlin"
```

Die Beispiel-IP durch die tatsächliche IP der HA-VM ersetzen. `app_origin` ist die exakte Browseradresse inklusive Port, ohne Pfad und ohne abschließenden Schrägstrich. Bei geändertem Host-Port auch diese Adresse ändern. Ohne gültigen Ursprung startet die App absichtlich nicht; sie akzeptiert keine beliebigen Browser-Ursprünge.

Beim ersten Start ein eigenes Passwort mit mindestens zwölf Zeichen setzen. Anschließend kann das Konfigurationsfeld `app_password` geleert werden: Der gespeicherte Passwort-Hash bleibt erhalten. Ein geänderter Optionswert setzt ein bestehendes Passwort nicht zurück. Spätere Passwortänderungen erfolgen unter **Verlauf → Einstellungen → Zugang & Sicherheit** und beenden die bisherigen Sitzungen.

Für einen bereits eingerichteten HTTPS-Reverse-Proxy auf den App-Port:

```yaml
app_password: ""
app_origin: "https://aufgaben.example.de"
cookie_secure: true
timezone: "Europe/Berlin"
```

Bei einer frischen Installation auch hier zuerst ein Startpasswort setzen. Nach Optionsänderungen neu starten. Danach die HTTPS-Adresse öffnen; „Weboberfläche öffnen“ verweist weiterhin auf den lokalen HTTP-Port. Eine externe Home-Assistant-Cloud-Adresse macht diesen separaten Port nicht automatisch erreichbar. Für unterwegs einen vorhandenen VPN-Zugang oder den eigenen HTTPS-Proxy verwenden. Die iPhone-PWA benötigt vertrauenswürdiges HTTPS; die LAN-HTTP-Adresse liefert die normale Weboberfläche.

Diese Version hat kein Ingress, keine HA-Sensoren und keine MQTT-Anbindung. Sie benötigt weder Home-Assistant-API-Zugriff noch Docker-Zugriff oder Host-Netzwerk. Die Haushaltsanmeldung bleibt getrennt von der Home-Assistant-Anmeldung.

## Datenübernahme und Sicherung

In der neuen Installation anmelden, unter **Verlauf → Einstellungen** die vorher exportierte JSON-Datei zur Wiederherstellung wählen und `WIEDERHERSTELLEN` eingeben. Die Zielinstallation wird dabei ersetzt. Danach mit dem **Passwort der Sicherung** erneut anmelden. Die laufende bisherige Installation und ihre Daten werden nicht automatisch verändert. Beide Geräte nach der Übernahme auf die neue Adresse umstellen.

Die Datenbank liegt unter `/data/wieder-dran.sqlite3`, Sicherungen gegebenenfalls unter `/data/backups/`. Dieses private Verzeichnis bleibt bei Neustart und App-Update erhalten. Die App bei Home-Assistant-Sicherungen mit auswählen. `backup: cold` stoppt den Dienst während der Sicherung, damit SQLite samt Journal konsistent gesichert wird ([HA-Konfiguration](https://contributors.home-assistant.io/apps/reference/configuration/#backups)). Zusätzlich JSON-Sicherungen extern aufbewahren. JSON enthält den Passwort-Hash und ist vertraulich. Home-Assistant-Sicherungen enthalten auch die App-Optionen und damit gegebenenfalls das dort eingetragene Startpasswort.

Der Startprozess liest die geschützten Supervisor-Optionen und bereitet nur die Datenbankrechte vor. Der Webserver läuft anschließend als Benutzer 10001. App-Updates erhalten `/data`; eine Deinstallation kann es löschen. Zum Aktualisieren nicht deinstallieren.

## Updates und Diagnose

Vor einem Update eine HA-Sicherung und einen JSON-Export erstellen. Ein neues vollständiges Paket in denselben lokalen App-Ordner kopieren, im Store nach Updates suchen und aktualisieren. Die Versionsnummer in `config.json` muss für neue Veröffentlichungen steigen; bei unveränderter Version die Home-Assistant-Funktion **Neu erstellen / Rebuild** verwenden.

Wenn die App nicht erscheint, Ordnerstruktur und Supervisor-Protokoll prüfen. Bei Startproblemen das App-Protokoll ansehen: häufig sind Ursprung oder Passwort nicht gesetzt. Bei nicht erreichbarer Oberfläche IP der HA-VM, Host-Port und App-Status prüfen. Bei CSRF-/Ursprungsfehlern die Browseradresse exakt mit `app_origin` vergleichen. Nach Änderung von `cookie_secure` über die dazu passende HTTPS-/HTTP-Adresse neu anmelden.

## Paket neu erzeugen

Im Quellprojekt:

```sh
python3 scripts/package-homeassistant.py
```

Die aktuelle Version landet unter `artifacts/`. Das Vorlagenverzeichnis allein ist nicht vollständig; der Generator ergänzt Backend, Migrationen, Frontend und Backup-Skript. Er verwendet eine Quellenauswahl und übernimmt keine `.env`, Haushaltsdatenbanken oder lokalen Abhängigkeiten.

Für ein eigenes, noch zu veröffentlichendes Git-Repository:

```sh
python3 scripts/package-homeassistant.py --repository-url https://github.com/DEIN-NAME/wieder-dran-addon
```

Das zusätzliche Repository-ZIP enthält Metadaten und README. Die Beispieladresse durch die tatsächliche Repository-Adresse ersetzen, den ZIP-Inhalt in dessen Wurzel veröffentlichen und erst dann diese Adresse im HA-App-Store unter **Repositories** hinzufügen. Das Skript veröffentlicht nichts selbst.

Ein isolierter Container-Test ist mit `./scripts/check-docker.sh --homeassistant` möglich. Er baut aus dem erzeugten ZIP und prüft Weboberfläche, Anmeldung, Aufgabe, Erledigung, Sicherung und Datenerhalt nach Neustart in einem eigenen Testvolume. Dies ersetzt keine Installation im echten HA-Supervisor. Tatsächlich ausgeführte Prüfungen sind im Projekt unter `docs/TESTS.md` dokumentiert.


## Neu in 1.1.3

- Der Stift öffnet auf Aufgabenkarten und in den Details dasselbe Bearbeitungsformular. Weitere Aktionen findest du im Drei-Punkte-Menü.
- Über „Aufgabe löschen“ im Formular oder im Menü kannst du eine Aufgabe nach Bestätigung samt Verlauf endgültig löschen. Beim Archivieren bleibt der Verlauf erhalten.
- Der Zeitstrahl zeigt zwölf Tage ohne horizontales Scrollen. Beim Aktualisieren bleibt die vertikale Scrollposition erhalten.

## Neu in 1.1.0

- Das App-Logo öffnet die Heute-Ansicht, auch mobil.
- Planung als 30-Tage-Zeitstrahl mit 14 sichtbaren Tagen, horizontalem Scrollen und schraffierten Prognosen.
- „Wichtig“ zeigt !!! hinter dem Namen und ! in der Zeitleiste.
- „Finanzen und Verträge“ bietet Anbieter, Vertragsbeginn, Mindestlaufzeit, Kündigungsfrist und Erinnerungsvorlauf. Die zusätzliche Kategorie „Verträge“ wird einschließlich ihrer Aufgaben automatisch zusammengeführt.
- Neue Vertragsangaben berechnen die erste Kündigungsmöglichkeit aus dem Beginn und der Mindestlaufzeit. Der Vertrag läuft danach weiter; die Prüfung ist eine einmalige Erinnerung.
- Direkter Bearbeiten-Button auf Aufgaben, einheitliche neutrale Aktionsbuttons, überarbeitete Detailabstände und kleine Formularhilfen.
- Gelbes iOS-App-Symbol mit zwei Pfeilen. Bei einem bereits gespeicherten alten Symbol die Web-App gegebenenfalls erneut zum Home-Bildschirm hinzufügen.

Vor dem Update eine Sicherung anlegen. Normales App-Update installieren; nicht deinstallieren. Neue Datenbankmigrationen werden beim Start ausgeführt. Vorhandene Aufgaben und Vertragsdaten bleiben erhalten. Ältere JSON-Sicherungen werden weiterhin unterstützt; die ehemalige Kategorie „Verträge“ wird beim Import ebenfalls zusammengeführt.
