# Was essen wir? und Wieder dran! neben Pi-hole installieren

Diese Anleitung richtet sich an Einsteiger. Sie installiert beide Apps auf deinem vorhandenen Raspberry Pi. Pi-hole bleibt installiert. Home Assistant wird nicht benötigt.

Voraussetzung ist Raspberry Pi OS oder Debian mit **64 Bit**. Für den ersten Build braucht der Pi Internet und mehrere GB freien Speicher. Die Apps werden nacheinander gebaut, damit sie dabei nicht gleichzeitig Arbeitsspeicher beanspruchen.

## 1. Mit dem Raspberry Pi verbinden

Wenn du bereits ein Terminal auf dem Pi geöffnet hast, gehe zu Schritt 2.

Sonst öffne auf deinem Computer **Terminal** (Mac) oder **PowerShell/Windows Terminal** (Windows) und verbinde dich:

```sh
ssh DEIN-BENUTZERNAME@192.168.1.20
```

Ersetze `DEIN-BENUTZERNAME` durch deinen Pi-Benutzernamen und `192.168.1.20` durch die IP deines Pi. Die IP ist dieselbe, über die du seine Pi-hole-Oberfläche erreichst. Sie steht auch in der Geräteliste deines Routers. `pi` ist nicht bei jeder Installation der Benutzername.

Bei der ersten Verbindung den angezeigten Fingerabdruck prüfen und bestätigen. Danach das Pi-Passwort eingeben. Dass dabei keine Zeichen erscheinen, ist normal.

**Alle folgenden Befehle führst du im Terminal des Pi aus.** Codeblöcke der Reihe nach kopieren, jeweils mit Enter ausführen und auf das Ende warten.

## 2. Den vorhandenen Pi prüfen

```sh
dpkg --print-architecture
cat /etc/os-release
free -h
df -h /
hostname -I
```

- Der erste Befehl muss `arm64` anzeigen. Bei `armhf` ist das Betriebssystem 32 Bit; diese Anleitung dann nicht weiter ausführen. Die vorhandene SD-Karte mit Pi-hole nicht einfach neu beschreiben.
- Diese Installationsschritte passen zu Raspberry Pi OS/Debian **Bookworm** oder **Trixie**. Bei einem anderen System zuerst die passende Docker-Anleitung prüfen.
- `free -h` zeigt den Arbeitsspeicher, `df -h /` den freien Speicherplatz.
- `hostname -I` zeigt die IP-Adressen. Verwende die LAN-Adresse, über die du Pi-hole öffnest. Spätere Docker-Adressen mit `172.…` sind dafür nicht gedacht.

Die Pi-IP sollte gleich bleiben. Falls noch nicht eingerichtet, im Router für den Pi „immer dieselbe IPv4-Adresse“ bzw. eine DHCP-Reservierung aktivieren. Vor Beginn die Pi-hole-Einstellungen über dessen **Teleporter** exportieren und auf dem Computer speichern.

Prüfe, ob die geplanten App-Ports frei sind:

```sh
sudo ss -ltnp 'sport = :3000 or sport = :3001'
```

Nur eine Tabellenüberschrift ohne weitere Zeilen bedeutet: Beide Ports sind frei. Falls dort bereits ein Dienst steht, nicht beenden, sondern zuerst andere App-Ports festlegen.

## 3. Prüfen, ob Docker schon vorhanden ist

```sh
docker --version
sudo docker compose version
```

**Wenn beide Befehle eine Versionsnummer anzeigen:** Docker ist vorhanden. Schritt 4 überspringen, direkt zu Schritt 5 gehen. Das gilt insbesondere, wenn Pi-hole schon in Docker läuft.

**Wenn Docker nicht gefunden wird:** Mit Schritt 4 fortfahren.

Wenn Docker vorhanden ist, aber nur `docker compose` fehlt: Docker nicht neu installieren oder deinstallieren. Zuerst klären, wie die bestehende Installation eingerichtet wurde.

## 4. Docker installieren – nur wenn es noch fehlt

Die folgenden Befehle richten die offizielle Docker-Paketquelle für ein unterstütztes Debian-basiertes 64-Bit-System ein. Pi-hole wird dabei nicht deinstalliert. Grundlage: [Docker-Anleitung für Debian](https://docs.docker.com/engine/install/debian/).

```sh
sudo apt update
sudo apt install -y ca-certificates curl git nano
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
```

Dann diesen gesamten Block einschließlich der letzten Zeile `EOF` kopieren:

```sh
sudo tee /etc/apt/sources.list.d/docker.sources > /dev/null <<EOF
Types: deb
URIs: https://download.docker.com/linux/debian
Suites: $(. /etc/os-release && echo "$VERSION_CODENAME")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
```

Jetzt installieren:

```sh
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo docker run --rm hello-world
sudo docker compose version
```

Bei `Hello from Docker!` und einer Compose-Versionsnummer hat es funktioniert. Falls die Paketverwaltung einen Konflikt meldet, nicht auf Verdacht vorhandene Docker-Pakete entfernen; besonders dann nicht, wenn Pi-hole bereits einen Container verwendet.

Öffne jetzt einmal deine bisherige Pi-hole-Oberfläche und prüfe auf einem anderen Gerät, ob Internetseiten weiterhin laden. Danach mit den Apps fortfahren.

## 5. Arbeitsordner anlegen

Auch wenn du Schritt 4 übersprungen hast:

```sh
sudo apt install -y git nano
mkdir -p ~/haushalts-apps
cd ~/haushalts-apps
```

`~` bedeutet dein persönliches Benutzerverzeichnis. Darin liegen künftig die beiden App-Ordner.

## 6. Wieder dran! installieren

```sh
cd ~/haushalts-apps
git clone https://github.com/trs3/wieder-dran-addon.git
cd wieder-dran-addon
cp .env.example .env
chmod 600 .env
nano .env
```

`nano` ist ein einfacher Texteditor. Trage diese Werte ein; ersetze die Beispiel-IP durch die **IP deines Pi** und das Beispielpasswort durch ein **eigenes Passwort mit mindestens zwölf Zeichen**:

```dotenv
APP_PASSWORD='HIER-EIN-EIGENES-LANGES-PASSWORT-EINTRAGEN'
BIND_ADDRESS=0.0.0.0
APP_PORT=3001
APP_ORIGIN=http://192.168.1.20:3001
COOKIE_SECURE=false
APP_TIMEZONE=Europe/Berlin
```

Vorhandene Zeilen anpassen, nicht doppelt hinzufügen. Für das Passwort innerhalb der einfachen Anführungszeichen kein weiteres einfaches Anführungszeichen verwenden.

Speichern: **Strg+O**, dann **Enter**. Beenden: **Strg+X**. Auch auf dem Mac ist hier die Control-Taste gemeint, nicht Command.

Starten:

```sh
sudo docker compose up -d --build
sudo docker compose ps
```

Der erste Build kann mehrere Minuten dauern. Viele Textzeilen sind normal. Falls der Befehl mit einem Fehler endet, zunächst die Fehlermeldung klären, bevor du die zweite App installierst.

Öffne auf deinem Computer oder iPhone im selben Heimnetz:

```text
http://192.168.1.20:3001
```

Wieder die echte Pi-IP verwenden. Melde dich mit dem eben festgelegten Passwort an.

## 7. Was essen wir? installieren

Das GitHub-Repository enthält bisher das Home-Assistant-Paket. Sein Startprogramm kann auch ohne Home Assistant starten. Für den normalen Docker-Betrieb legen wir deshalb eine eigene kleine Compose-Datei an; der vorhandene Dockerfile im Unterordner wird verwendet.

```sh
cd ~/haushalts-apps
git clone https://github.com/trs3/was-essen-wir-addon.git
cd was-essen-wir-addon
nano compose.pi.yml
```

In die neue Datei diesen Text einfügen. Die Einrückungen mit Leerzeichen gehören dazu:

```yaml
name: was-essen-wir
services:
  app:
    build:
      context: ./was_essen_wir
    restart: unless-stopped
    ports:
      - "3000:8000"
    environment:
      TZ: Europe/Berlin
    volumes:
      - essen_data:/data
    security_opt:
      - no-new-privileges:true
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
volumes:
  essen_data:
```

Speichern: **Strg+O**, **Enter**, dann **Strg+X**.

Konfiguration prüfen und starten:

```sh
sudo docker compose -f compose.pi.yml config --quiet
sudo docker compose -f compose.pi.yml up -d --build
sudo docker compose -f compose.pi.yml ps
```

Der erste Befehl gibt bei Erfolg nichts aus. Meldet er einen Fehler, prüfe die Einrückungen in `nano compose.pi.yml`.

Nach dem Build öffnen:

```text
http://192.168.1.20:3000
```

Beim ersten Öffnen legst du in der App ein gemeinsames Haushalts-Passwort fest. Die App startet mit leerem Datenbestand; Gerichte kannst du danach anlegen oder aus einer vorhandenen Sicherung übernehmen.

Hinweis zum Prüfstand: Die Compose-Datei hier ist aus dem vorhandenen Dockerfile und Startprogramm abgeleitet. Sie wurde noch nicht auf deinem Raspberry Pi gebaut und gestartet.

## 8. Diese Adressen verwendest du künftig

| Anwendung | Adresse bei der Beispiel-IP |
| --- | --- |
| Pi-hole | Deine bisherige Pi-hole-Adresse |
| Was essen wir? | `http://192.168.1.20:3000` |
| Wieder dran! | `http://192.168.1.20:3001` |

Die Nummer hinter dem Doppelpunkt ist der Port. Die Apps verwenden 3000 und 3001; Pi-holes übliche DNS- und Web-Ports werden dafür nicht belegt. Quelle: [Pi-hole-Portübersicht](https://docs.pi-hole.net/main/prerequisites/#ports).

Docker startet beide Apps nach einem Pi-Neustart automatisch wieder. Du musst das Terminal dafür nicht offen lassen. Die Daten bleiben in getrennten Docker-Volumes gespeichert.

Diese Einrichtung ist für den Zugriff im Heimnetz per HTTP gedacht. Dafür im Router keine Portfreigaben ins Internet anlegen. Für den normalen iPhone-Browser reicht HTTP; für die vollständige iPhone-Web-App mit Service Worker später HTTPS mit einem vertrauenswürdigen Zertifikat einrichten.

## 9. Sicherungen und Updates

Regelmäßig in beiden Apps eine vollständige JSON-Sicherung herunterladen und auf einem anderen Gerät aufbewahren. Vor einem Update ebenfalls sichern. Eine Sicherung lässt sich in der jeweiligen App wiederherstellen.

Wieder dran! aktualisieren:

```sh
cd ~/haushalts-apps/wieder-dran-addon
git pull --ff-only
sudo docker compose up -d --build
```

Was essen wir? aktualisieren:

```sh
cd ~/haushalts-apps/was-essen-wir-addon
git pull --ff-only
sudo docker compose -f compose.pi.yml up -d --build
```

Die Dateien `.env` und `compose.pi.yml` bleiben dabei normalerweise erhalten. Meldet Git einen Konflikt, nicht mit einem erzwungenen Zurücksetzen weitermachen.

**Nicht `docker compose down -v` verwenden:** Das `-v` löscht die zugehörigen Daten-Volumes. Für normale Updates reicht `up -d --build`.

## 10. Wenn eine App nicht erreichbar ist

Zuerst prüfen: Stimmt die Pi-IP? Ist das Handy im selben Heimnetz? Steht der richtige Port in der Adresse?

Wieder dran!:

```sh
cd ~/haushalts-apps/wieder-dran-addon
sudo docker compose ps
sudo docker compose logs --tail=80 app
```

Was essen wir?:

```sh
cd ~/haushalts-apps/was-essen-wir-addon
sudo docker compose -f compose.pi.yml ps
sudo docker compose -f compose.pi.yml logs --tail=80 app
```

- **`Permission denied` beim Docker-Zugriff:** Das `sudo` vor dem Befehl verwenden.
- **`Address already in use`:** Der App-Port ist belegt. Nicht Pi-hole abschalten; einen freien App-Port wählen und die Browseradresse sowie bei Wieder dran! auch `APP_ORIGIN` entsprechend ändern.
- **`Killed` beim Bauen:** Häufig reicht der freie Arbeitsspeicher nicht. Nicht ständig neu versuchen; die Images können stattdessen auf einem anderen Rechner für ARM64 vorgebaut werden.
- **Anmeldung in Wieder dran! klappt über HTTP nicht:** `COOKIE_SECURE=false` und den exakten `APP_ORIGIN` prüfen; nach Änderungen `sudo docker compose up -d` ausführen.
- **Pi-hole oder DNS funktioniert nach einem Schritt nicht mehr:** Zuerst diesen Fehler klären. Keine Router-DNS-Einstellungen oder Pi-hole-Ports auf Verdacht ändern.

Passwörter und Sicherungen nicht zusammen mit Fehlermeldungen öffentlich posten.
