# Wieder dran! mit Docker Compose

Das Repository unterstützt normalen Docker-Betrieb und Home Assistant OS. Für Docker wird der **Dockerfile im Repository-Hauptverzeichnis** verwendet. Die Quellen liegen gemeinsam unter `wieder_dran/`; dessen eigener Dockerfile ist ausschließlich für Home Assistant vorgesehen. Der normale Container benötigt keine `/data/options.json` und keinen Supervisor.

## Erstinstallation

Docker Engine mit Compose v2 bzw. Docker Desktop und ein 64-Bit-System (amd64 oder arm64) verwenden. Das funktioniert auch mit Synology Container Manager oder einem Raspberry Pi mit 64-Bit-Betriebssystem. Beim Bauen werden die öffentlichen Image-, npm- und Python-Paketquellen benötigt; die laufende Anwendung braucht keine externen Dienste.

```sh
git clone https://github.com/trs3/wieder-dran-addon.git
cd wieder-dran-addon
cp .env.example .env
```

In `.env` zuerst **APP_PASSWORD durch ein eigenes Passwort mit mindestens zwölf Zeichen ersetzen**. Das Beispielpasswort wird beim ersten Start abgelehnt. Danach:

```sh
docker compose up -d --build
docker compose ps
```

Lokal öffnen: **http://localhost:3001**. Standardmäßig ist die App nur auf dem Docker-Rechner erreichbar. Das Passwort bleibt nach dem ersten Start in der Datenbank gespeichert; spätere Änderungen in `.env` setzen es nicht zurück. Eine Passwortänderung ist in der App unter **Verlauf → Einstellungen → Zugang & Sicherheit** möglich.

## Zugriff im Heimnetz

Für einen HTTP-Test im vertrauten Heimnetz in `.env` die tatsächliche Server-IP eintragen:

```dotenv
BIND_ADDRESS=0.0.0.0
APP_PORT=3001
APP_ORIGIN=http://192.168.1.20:3001
COOKIE_SECURE=false
```

Anschließend `docker compose up -d` ausführen und auf beiden Geräten **http://192.168.1.20:3001** öffnen. IP-Adresse ersetzen. `APP_ORIGIN` muss genau zur Browseradresse passen, einschließlich Protokoll und Port. Falls der Port belegt ist, `APP_PORT` und den Port in `APP_ORIGIN` gemeinsam ändern.

## HTTPS und iPhone-Web-App

Für einen vorhandenen HTTPS-Reverse-Proxy:

```dotenv
APP_ORIGIN=https://aufgaben.example.de
COOKIE_SECURE=true
BIND_ADDRESS=127.0.0.1
```

Der Proxy leitet intern an `http://127.0.0.1:3001` weiter. Läuft er auf einem anderen Rechner oder im eigenen Container, die passende erreichbare Serveradresse als Bind-Adresse verwenden und den Zugriff auf den Proxy beschränken. Der Hostname wird an der Domainwurzel verwendet, ohne Unterpfad. Anschließend `docker compose up -d` und die HTTPS-Adresse öffnen. Bei reinem HTTP bleibt `COOKIE_SECURE=false`.

Auf dem iPhone die HTTPS-Adresse in Safari öffnen und über **Teilen → Zum Home-Bildschirm** hinzufügen. Das gelbe App-Symbol mit zwei Pfeilen ist enthalten. Die App benötigt eine Verbindung zu ihrem Server.

## Daten und Sicherungen

Compose legt das benannte Volume `wieder-dran_wieder_data` an. Es enthält die Datenbank `/data/wieder-dran.sqlite3` und gegebenenfalls Sicherungen. Unter einem abweichenden Compose-Projektnamen ändert sich das Präfix. Mac und Linux benötigen dafür keinen lokalen Datenordner und keine manuelle Rechtevergabe. Der Webserver läuft als Benutzer 10001 mit schreibgeschütztem Container-Dateisystem.

JSON-Sicherungen können in der Oberfläche heruntergeladen und wiederhergestellt werden. Für eine konsistente SQLite-Onlinesicherung:

```sh
docker compose exec -T app python /app/backup.py
```

Das Skript gibt einen datierten Pfad aus. Diese Datei mit dem konkreten Namen auf den Rechner kopieren, beispielsweise:

```sh
docker compose cp app:/data/backups/wieder-dran-20261129-120000.sqlite3 ./wieder-dran-backup.sqlite3
```

Den Beispielnamen durch den ausgegebenen Pfad ersetzen. Sicherungen extern aufbewahren. **`docker compose down -v` löscht das Datenvolume.** Normale Neustarts, Container-Neuerstellung und Updates behalten es.

Eine bestehende Home-Assistant-Installation und eine neue Docker-Installation haben jeweils eigene Daten. Für einen Umzug die JSON-Sicherung aus der bisherigen App exportieren und in der neuen App wiederherstellen. Dabei werden die Daten der Zielinstallation ersetzt; danach mit dem Passwort der Sicherung anmelden.

## Updates

Vor einem Update eine JSON- oder SQLite-Sicherung erstellen. Dann im selben Repository-Verzeichnis:

```sh
git pull --ff-only
docker compose up -d --build
docker compose ps
docker compose logs --tail=80 app
```

Die eigene `.env` bleibt erhalten und ist in Git ausgeschlossen. Projektnamen und Volume beibehalten. Migrationen werden automatisch beim Start ausgeführt. Nicht deinstallieren und nicht `down -v` verwenden.

## Synology und Raspberry Pi

Auf Synology den vollständigen Repository-Inhalt in einen Projektordner kopieren, `.env.example` nach `.env` kopieren und konfigurieren. Im Container Manager ein Projekt mit der **docker-compose.yml im Hauptverzeichnis** anlegen und bauen/starten. Der Unterordner `wieder_dran` muss mitkopiert werden. Ein vorhandener DSM-HTTPS-Proxy kann auf den veröffentlichten Port zeigen.

Auf einem Raspberry Pi ein 64-Bit-System und Docker mit Compose verwenden; anschließend dieselben Clone-/Startbefehle ausführen. 32-Bit armv7 wird nicht unterstützt. Bei knappem Arbeitsspeicher benötigt insbesondere der Frontend-Build zusätzlichen Platz und RAM.

## Fehlerdiagnose

- **Start schlägt fehl:** `docker compose logs --tail=80 app` prüfen; häufig wurde das Beispielpasswort nicht ersetzt.
- **Anmeldung über HTTP klappt nicht:** `COOKIE_SECURE=false` verwenden und Container neu erstellen.
- **Ursprungsfehler:** `APP_ORIGIN` exakt mit der Browseradresse vergleichen und `docker compose up -d` ausführen.
- **Von anderen Geräten nicht erreichbar:** Bind-Adresse, Server-IP, Host-Port und Firewall prüfen. `localhost` bezeichnet jeweils das aktuelle Gerät.

Der Compose-Test aus dem Quellprojekt prüft das erzeugte Repository-Paket mit eigener Projektkennung und eigenem Testvolume; produktive Daten werden dabei nicht verwendet.
