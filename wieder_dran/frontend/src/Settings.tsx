import { version } from "../package.json";
import { useState } from "react";
import {
  Check,
  Download,
  LogOut,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { api, errorMessage, post } from "./api";
import { Modal } from "./UI";
import type { Entity, Snapshot } from "./types";

function CategoryRow({
  category,
  onChanged,
  onError,
}: {
  category: Entity;
  onChanged: () => Promise<void>;
  onError: (e: unknown) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      await api(`/categories/${category.id}`, {
        method: "PUT",
        body: JSON.stringify({ name }),
      });
      setEditing(false);
      await onChanged();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (
      !window.confirm(
        `Kategorie „${category.name}“ löschen? Zugeordnete Aufgaben und ihr Verlauf bleiben erhalten.`,
      )
    )
      return;
    setBusy(true);
    try {
      await api(`/categories/${category.id}`, { method: "DELETE" });
      await onChanged();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="category-row">
      {editing ? (
        <input
          aria-label="Kategoriename"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      ) : (
        <span>{category.name}</span>
      )}
      <button
        className="icon-button"
        disabled={busy || !name.trim()}
        aria-label={editing ? "Kategorie speichern" : "Kategorie umbenennen"}
        onClick={() => (editing ? void save() : setEditing(true))}
      >
        {editing ? <Check size={17} /> : <Pencil size={17} />}
      </button>
      <button
        className="icon-button"
        disabled={busy}
        aria-label={`Kategorie ${category.name} löschen`}
        onClick={() => void remove()}
      >
        <Trash2 size={17} />
      </button>
    </div>
  );
}

export default function Settings({
  snapshot,
  onClose,
  onChanged,
  onLogout,
}: {
  snapshot: Snapshot;
  onClose: () => void;
  onChanged: () => Promise<void>;
  onLogout: () => void;
}) {
  const [names, setNames] = useState(snapshot.members.map((m) => m.name));
  const [theme, setTheme] = useState(snapshot.settings.theme || "system");
  const [newCategory, setNewCategory] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [confirm, setConfirm] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  async function run(work: () => Promise<void>, success: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await work();
      setMessage(success);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function addCategory() {
    await api("/categories", {
      method: "POST",
      body: JSON.stringify({ name: newCategory }),
    });
    setNewCategory("");
    await onChanged();
  }
  async function restore() {
    if (!restoreFile) return;
    if (restoreFile.size > 20 * 1024 * 1024)
      throw new Error("Die Sicherung darf maximal 20 MB groß sein.");
    await api("/backup/import", {
      method: "POST",
      headers: { "X-Confirm-Restore": confirm },
      body: await restoreFile.text(),
    });
    onLogout();
  }
  async function csv(file: File) {
    if (file.size > 2 * 1024 * 1024)
      throw new Error("Die CSV darf maximal 2 MB groß sein.");
    const r = await api<{ imported: number }>("/import/csv", {
      method: "POST",
      headers: { "Content-Type": "text/csv; charset=utf-8" },
      body: await file.text(),
    });
    await onChanged();
    setMessage(`${r.imported} Aufgaben importiert.`);
  }
  return (
    <Modal
      title="Euer Haushalt."
      subtitle="So passt Wieder dran! zu euch."
      onClose={onClose}
    >
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="success-message" role="status">
          {message}
        </p>
      )}
      <section className="settings-section">
        <h3>Gemeinsam zu Hause</h3>
        <form
          className="task-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await api("/settings", {
                method: "PUT",
                body: JSON.stringify({ member_names: names, theme }),
              });
              await onChanged();
            }, "Einstellungen gespeichert.");
          }}
        >
          <fieldset disabled={busy}>
            <div className="form-grid">
              {names.map((name, index) => (
                <label key={index}>
                  Person {index + 1}
                  <input
                    required
                    maxLength={60}
                    value={name}
                    onChange={(e) =>
                      setNames(
                        names.map((n, i) => (i === index ? e.target.value : n)),
                      )
                    }
                  />
                </label>
              ))}
            </div>
            <label>
              Erscheinungsbild
              <select value={theme} onChange={(e) => setTheme(e.target.value)}>
                <option value="system">Wie das Gerät</option>
                <option value="light">Hell</option>
                <option value="dark">Dunkel</option>
              </select>
            </label>
            <button className="button secondary">
              Einstellungen speichern
            </button>
          </fieldset>
        </form>
      </section>
      <section className="settings-section">
        <h3>Eure Bereiche</h3>
        <p>Kategorien umbenennen, ergänzen oder entfernen.</p>
        <div className="category-list">
          {snapshot.categories.map((c) => (
            <CategoryRow
              key={c.id}
              category={c}
              onChanged={onChanged}
              onError={(e) => setError(errorMessage(e))}
            />
          ))}
        </div>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run(addCategory, "Kategorie hinzugefügt.");
          }}
        >
          <input
            required
            maxLength={80}
            aria-label="Neue Kategorie"
            placeholder="Neuer Bereich"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
          />
          <button
            disabled={busy}
            className="button secondary"
            aria-label="Kategorie hinzufügen"
          >
            <Plus size={20} />
          </button>
        </form>
      </section>
      <section className="settings-section">
        <h3>Eure Daten bleiben bei euch.</h3>
        <p>
          Die JSON-Sicherung enthält Aufgaben, Verlauf, Einstellungen und den
          Zugangshash. Bewahre sie geschützt auf.
        </p>
        <a className="button secondary" href="/api/backup/export" download>
          <Download size={17} />
          JSON-Sicherung herunterladen
        </a>
        <details>
          <summary>Aufgaben aus CSV importieren</summary>
          <p>
            UTF-8, mit Komma oder Semikolon. Alle Zeilen werden vor dem
            Speichern geprüft.
          </p>
          <a className="text-button" href="/aufgaben-beispiel.csv" download>
            CSV-Beispiel herunterladen
          </a>
          <label className="file-label">
            <Upload size={17} />
            CSV auswählen
            <input
              type="file"
              accept=".csv,text/csv"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file)
                  void run(() => csv(file), "CSV-Import abgeschlossen.");
                e.target.value = "";
              }}
            />
          </label>
        </details>
        <details className="restore-section">
          <summary>JSON-Sicherung wiederherstellen</summary>
          <p>
            Dies ersetzt alle aktuellen Haushaltsdaten einschließlich des
            Verlaufs und des Passworts. Lade vorher eine aktuelle Sicherung
            herunter. Eine zusätzliche Sicherheitskopie wird auf dem Server
            gespeichert. Danach ist eine erneute Anmeldung nötig.
          </p>
          <label className="file-label">
            <Upload size={17} />
            {restoreFile ? restoreFile.name : "JSON-Datei auswählen"}
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => setRestoreFile(e.target.files?.[0] || null)}
            />
          </label>
          <label className="confirmation-label">
            Zur Bestätigung WIEDERHERSTELLEN eingeben
            <input
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="off"
            />
          </label>
          <button
            className="button danger"
            disabled={busy || !restoreFile || confirm !== "WIEDERHERSTELLEN"}
            onClick={() =>
              void run(restore, "Wiederherstellung abgeschlossen.")
            }
          >
            Alle Daten ersetzen
          </button>
        </details>
      </section>
      <section className="settings-section">
        <h3>
          <ShieldCheck size={18} />
          Zugang & Sicherheit
        </h3>
        <p>
          Ein gemeinsamer, passwortgeschützter Zugang für euren Haushalt. Beide
          können alle Aufgaben verwalten.
        </p>
        <details>
          <summary>Passwort ändern</summary>
          <form
            className="task-form"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await post("/password", {
                  current_password: currentPassword,
                  new_password: newPassword,
                });
                onLogout();
              }, "Passwort geändert.");
            }}
          >
            <label>
              Bisheriges Passwort
              <input
                type="password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
            </label>
            <label>
              Neues Passwort (mindestens 12 Zeichen)
              <input
                type="password"
                required
                minLength={12}
                maxLength={1024}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </label>
            <button className="button secondary" disabled={busy}>
              Passwort ändern und abmelden
            </button>
          </form>
        </details>
        <button
          className="button subtle logout-button"
          onClick={() =>
            void run(async () => {
              await post("/logout", {});
              onLogout();
            }, "Abgemeldet.")
          }
        >
          <LogOut size={17} />
          Abmelden
        </button>
      </section>
      <div className="settings-footer">
        Wieder dran! · Version {version}
        <br />
        Auf eurem Server. Für euren Alltag.
      </div>
    </Modal>
  );
}
