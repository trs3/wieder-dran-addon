import { useEffect, useState, type FormEvent } from "react";
import { CalendarDays, ChevronDown, Info, Plus } from "lucide-react";
import { api, dateLabel, errorMessage, plusDays, post } from "./api";
import { Modal } from "./UI";
import type { Rule, Snapshot, Task } from "./types";

export interface Preset {
  title: string;
  interval: number;
  unit: Rule["unit"];
}
export const presets: Preset[] = [
  { title: "Bettwäsche wechseln", interval: 2, unit: "week" },
  { title: "Brühgruppe reinigen", interval: 1, unit: "week" },
  { title: "Rauchmelder kontrollieren", interval: 1, unit: "year" },
];
export default function TaskForm({
  snapshot,
  task,
  duplicate,
  preset,
  onClose,
  onSaved,
}: {
  snapshot: Snapshot;
  task?: Task;
  duplicate?: Task;
  preset?: Preset;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  // A duplicate supplies form values only. Saving still creates a new task,
  // without the source's identity, history or lifecycle state.
  const source = task ?? duplicate;
  const [title, setTitle] = useState(source?.title || preset?.title || "");
  const [notes, setNotes] = useState(source?.notes || "");
  const [category, setCategory] = useState(
    source?.category_id?.toString() || "",
  );
  const [categoryTouched, setCategoryTouched] = useState(!!source);
  const [member, setMember] = useState(source?.member_id?.toString() || "");
  const [priority, setPriority] = useState(source?.priority || "normal");
  const [lead, setLead] = useState(source?.lead_days ?? 7);
  const [rule, setRule] = useState<Rule>(
    (duplicate?.rule.kind === "completion"
      ? { ...duplicate.rule, anchor: duplicate.due_date ?? snapshot.today }
      : source?.rule) || {
      kind: "completion",
      interval: preset?.interval || 1,
      unit: preset?.unit || "week",
      anchor: snapshot.today,
      relative: false,
    },
  );
  const [due, setDue] = useState(source?.due_date || "");
  const [last, setLast] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function changeRule(change: Partial<Rule>) {
    setRule((r) => ({ ...r, ...change }));
    setDue("");
  }
  useEffect(() => {
    if (categoryTouched || !title.trim()) return;
    let alive = true;
    const timer = setTimeout(() => {
      api<{ category_id: number | null }>(
        "/category-suggestion?title=" + encodeURIComponent(title),
      )
        .then((r) => {
          if (alive) setCategory(r.category_id?.toString() || "");
        })
        .catch(() => {});
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [title, categoryTouched]);
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      void post<{ due_date: string | null }>("/recurrence/preview", {
        title: title || "Vorschau",
        rule,
        last_completed:
          last ||
          (task &&
          rule.kind === "completion" &&
          JSON.stringify(task.rule) !== JSON.stringify(rule)
            ? task.last_completed
            : null),
        due_date: due || null,
      })
        .then((r) => {
          if (alive) {
            setPreview(r.due_date);
            setPreviewError("");
          }
        })
        .catch((e) => {
          if (alive) {
            setPreview(null);
            setPreviewError(errorMessage(e));
          }
        });
    }, 200);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [rule, last, due, title, task]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = {
        title,
        notes,
        category_id: category ? Number(category) : null,
        member_id: member ? Number(member) : null,
        priority,
        lead_days: lead,
        rule,
        due_date: due || null,
        last_completed: last || null,
        ...(task ? { version: task.version } : {}),
      };
      await api(task ? `/tasks/${task.id}` : "/tasks", {
        method: task ? "PUT" : "POST",
        body: JSON.stringify(body),
      });
      await onSaved();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const weekdays = [
    "Sonntag",
    "Montag",
    "Dienstag",
    "Mittwoch",
    "Donnerstag",
    "Freitag",
    "Samstag",
  ];
  return (
    <Modal
      title={
        task
          ? "Aufgabe bearbeiten"
          : duplicate
            ? "Aufgabe duplizieren"
            : "Eine Sache weniger im Kopf."
      }
      subtitle={
        task
          ? "Eure bisherigen Erledigungen bleiben erhalten."
          : duplicate
            ? "Passe Name und Termin an. Die Kopie startet mit eigenem Verlauf."
            : "Einmal einrichten. Wir behalten den Rhythmus im Blick."
      }
      onClose={onClose}
    >
      <form onSubmit={submit} className="task-form">
        <fieldset disabled={busy}>
          <label>
            Was steht an?
            <input
              autoFocus
              required
              maxLength={200}
              placeholder="z. B. Bettwäsche wechseln"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <div className="form-grid">
            <label>
              Bereich
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setCategoryTouched(true);
                }}
              >
                <option value="">Automatisch / ohne Kategorie</option>
                {snapshot.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Zuständig
              <select
                value={member}
                onChange={(e) => setMember(e.target.value)}
              >
                <option value="">Gemeinsam / egal</option>
                {snapshot.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Wie wird der nächste Termin berechnet?
            <select
              value={rule.kind}
              onChange={(e) =>
                changeRule({
                  kind: e.target.value as Rule["kind"],
                  relative: false,
                })
              }
            >
              <option value="completion">Nach der letzten Erledigung</option>
              <option value="fixed">Nach festem Kalender</option>
              <option value="once">Einmalige Aufgabe</option>
            </select>
          </label>
          {rule.kind === "once" && (
            <div className="segmented">
              <button
                type="button"
                className={!rule.relative ? "active" : ""}
                onClick={() => changeRule({ relative: false })}
              >
                An einem Datum
              </button>
              <button
                type="button"
                className={rule.relative ? "active" : ""}
                onClick={() => changeRule({ relative: true })}
              >
                Nach einem Zeitraum
              </button>
            </div>
          )}
          {(rule.kind !== "once" || rule.relative) && (
            <div className="interval-input">
              <span>{rule.kind === "once" ? "Nach" : "Alle"}</span>
              <input
                aria-label="Anzahl des Intervalls"
                type="number"
                required
                min="1"
                max="1000"
                value={rule.interval}
                onChange={(e) =>
                  changeRule({ interval: Number(e.target.value) })
                }
              />
              <select
                aria-label="Einheit des Intervalls"
                value={rule.unit}
                onChange={(e) =>
                  changeRule({ unit: e.target.value as Rule["unit"] })
                }
              >
                <option value="day">Tage</option>
                <option value="week">Wochen</option>
                <option value="month">Monate</option>
                <option value="year">Jahre</option>
              </select>
            </div>
          )}
          <label>
            {rule.kind === "once" && rule.relative
              ? "Ausgangsdatum (z. B. Vertragsabschluss)"
              : rule.kind === "fixed"
                ? "Startdatum des festen Rhythmus"
                : "Erstes Fälligkeitsdatum"}
            <input
              type="date"
              required
              value={rule.anchor}
              onChange={(e) => changeRule({ anchor: e.target.value })}
            />
          </label>
          {rule.kind === "fixed" && rule.unit === "week" && (
            <label>
              Wochentag
              <select
                value={new Date(rule.anchor + "T12:00:00").getDay()}
                onChange={(e) => {
                  const current = new Date(rule.anchor + "T12:00:00").getDay();
                  changeRule({
                    anchor: plusDays(
                      rule.anchor,
                      (Number(e.target.value) - current + 7) % 7,
                    ),
                  });
                }}
              >
                {weekdays.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="field-hint">
            <Info size={15} />
            {rule.kind === "completion"
              ? "Der Abstand beginnt mit der tatsächlichen Erledigung neu."
              : rule.kind === "fixed"
                ? "Der Kalender-Rhythmus bleibt auch bei späterer Erledigung erhalten. Kurze Monate: letzter Monatstag."
                : "Nach der Erledigung ist diese Aufgabe abgeschlossen."}
          </p>
          <button
            type="button"
            className="advanced-toggle"
            onClick={() => setAdvanced(!advanced)}
          >
            <Plus size={16} />
            Weitere Angaben
            <ChevronDown size={16} className={advanced ? "rotated" : ""} />
          </button>
          {advanced && (
            <div className="advanced-fields">
              <label>
                Notizen
                <textarea
                  rows={3}
                  maxLength={10000}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Was hilft euch bei dieser Aufgabe?"
                />
              </label>
              <div className="form-grid">
                <label>
                  Priorität
                  <select
                    value={priority}
                    onChange={(e) =>
                      setPriority(e.target.value as Task["priority"])
                    }
                  >
                    <option value="normal">Normal</option>
                    <option value="high">Hoch</option>
                    <option value="low">Niedrig</option>
                  </select>
                </label>
                <label>
                  Vorlauf in Tagen
                  <input
                    type="number"
                    min="0"
                    max="365"
                    required
                    value={lead}
                    onChange={(e) => setLead(Number(e.target.value))}
                  />
                </label>
              </div>
              {!task && (
                <label>
                  Zuletzt erledigt (optional)
                  <input
                    type="date"
                    max={snapshot.today}
                    value={last}
                    onChange={(e) => {
                      setLast(e.target.value);
                      setDue("");
                    }}
                  />
                  <span className="field-hint">
                    Wird als Erledigung in den Verlauf übernommen.
                  </span>
                </label>
              )}
              <label>
                {task
                  ? "Aktuelle Fälligkeit neu festlegen"
                  : "Abweichende erste Fälligkeit (optional)"}
                <input
                  type="date"
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                />
              </label>
            </div>
          )}
          <div className="date-preview">
            <CalendarDays size={20} />
            <div>
              <span>Nächste Fälligkeit</span>
              <strong>
                {previewError
                  ? "Bitte Eingaben prüfen"
                  : preview
                    ? dateLabel(preview, true)
                    : "Nach Erledigung abgeschlossen"}
              </strong>
            </div>
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="button primary full" type="submit" disabled={busy}>
            {busy
              ? "Wird gespeichert …"
              : task
                ? "Änderungen speichern"
                : duplicate
                  ? "Kopie anlegen"
                  : "Aufgabe hinzufügen"}
          </button>
        </fieldset>
      </form>
    </Modal>
  );
}
