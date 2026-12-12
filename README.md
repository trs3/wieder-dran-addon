# Wieder dran! für Docker und Home Assistant

Wiederkehrende Aufgaben für zwei Personen. Eigenständige Weboberfläche, Python/FastAPI und SQLite. amd64 und aarch64.

## Docker Compose

```sh
git clone https://github.com/trs3/wieder-dran-addon.git
cd wieder-dran-addon
cp .env.example .env
```

In `.env` ein eigenes `APP_PASSWORD` mit mindestens zwölf Zeichen setzen. Dann:

```sh
docker compose up -d --build
```

Die App ist lokal unter **http://localhost:3001** erreichbar. Die Daten bleiben in einem benannten Docker-Volume erhalten. Für Heimnetz-Zugriff, HTTPS, Sicherungen, Updates und Synology siehe die [Docker-Anleitung](DOCKER.md). Das Image wird aus den enthaltenen Quellen gebaut; Home Assistant wird dafür nicht benötigt.

## Home Assistant

Im Home-Assistant-App-Store unter **⋮ → Repositories** diese Adresse hinzufügen:

```text
https://github.com/trs3/wieder-dran-addon
```

Alternativ [Repository direkt in Home Assistant hinzufügen](https://my.home-assistant.io/redirect/supervisor_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Ftrs3%2Fwieder-dran-addon). Dann „Wieder dran!“ installieren und vor dem ersten Start in den App-Optionen `app_origin` (z. B. `http://192.168.1.20:3001`) und `app_password` (mindestens zwölf Zeichen) setzen.

Die vollständige [Installations-, Update- und Sicherungsanleitung](wieder_dran/DOCS.md) gehört zum Paket. Die Weboberfläche läuft standardmäßig auf Port 3001; die Daten liegen im privaten App-Verzeichnis `/data`. Home Assistant OS mit Supervisor erforderlich. Keine MQTT-/Sensorintegration und kein Ingress.


## Version 1.1.0

Enthält den neuen Planungs-Zeitstrahl, Vertragsverwaltung im Bereich „Finanzen und Verträge“, Wichtig-Markierungen, direkte Bearbeitung und überarbeitete Formulare/Details. Das App-Logo führt zur Heute-Ansicht. Vorhandene Daten werden beim Update migriert; vorab eine Sicherung erstellen und anschließend regulär aktualisieren. Details stehen im [Änderungsprotokoll](wieder_dran/CHANGELOG.md).

## Raspberry Pi neben Pi-hole

Die [Schritt-für-Schritt-Anleitung](RASPBERRY-PI-ANLEITUNG.md) beschreibt die Einrichtung von „Wieder dran!“ und „Was essen wir?“ auf einem Raspberry Pi mit bestehendem Pi-hole.
