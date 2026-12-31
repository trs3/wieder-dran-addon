import DeleteTaskDialog from "./DeleteTaskDialog";
import { useEffect, useState, type FormEvent } from "react";
import { CalendarDays, ChevronDown, Info, Plus, Trash2 } from "lucide-react";
import { api, dateLabel, errorMessage, plusDays, post } from "./api";
import { FieldHelp, FormField, Modal } from "./UI";
import type { Contract, Rule, Snapshot, Task } from "./types";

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
  onDelete,
  onClose,
  onSaved,
}: {
  snapshot: Snapshot;
  task?: Task;
  duplicate?: Task;
  preset?: Preset;
  onDelete: (task: Task) => Promise<void>;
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
  const [contractEnabled, setContractEnabled] = useState(!!source?.contract);
  const [contract, setContract] = useState<Contract>(
    source?.contract || {
      supplier: "",
      end_date: null,
      start_date: snapshot.today,
      minimum_term: 12,
      minimum_term_unit: "month",
      notice_period: 1,
      notice_unit: "month",
      reminder_days: 28,
    },
  );
  const contractCategory =
    snapshot.categories.find((c) => c.id === Number(category))?.name ===
    "Finanzen und Verträge";
  const contractSection = contractCategory || !!source?.contract;
  const contractMode = contractSection && contractEnabled;
  const [contractDeadline, setContractDeadline] = useState<string | null>(null);
  const [minimumTermEnd, setMinimumTermEnd] = useState<string | null>(null);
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
  const [deleting, setDeleting] = useState<Task | null>(null);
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
          if (alive) {
            setCategory(r.category_id?.toString() || "");
            if (
              snapshot.categories.find((c) => c.id === r.category_id)?.name ===
              "Finanzen und Verträge"
            ) {
              setContractEnabled(true);
            }
          }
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
    if (contractMode && !(contract.start_date || contract.end_date)) {
      setPreview(null);
      setContractDeadline(null);
      setMinimumTermEnd(null);
      setPreviewError("Bitte Vertragsbeginn und Mindestlaufzeit eintragen.");
      return;
    }
    const timer = setTimeout(() => {
      void post<{
        due_date: string | null;
        contract_deadline?: string;
        minimum_term_end?: string;
      }>("/recurrence/preview", {
        title: title || "Vorschau",
        contract: contractMode ? contract : null,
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
            setContractDeadline(r.contract_deadline || null);
            setMinimumTermEnd(r.minimum_term_end || null);
            setPreviewError("");
          }
        })
        .catch((e) => {
          if (alive) {
            setPreview(null);
            setContractDeadline(null);
            setMinimumTermEnd(null);
            setPreviewError(errorMessage(e));
          }
        });
    }, 200);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [rule, last, due, title, task, contract, contractMode]);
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
        last_completed: contractMode ? null : last || null,
        contract: contractMode ? contract : null,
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
  if (deleting)
    return (
      <DeleteTaskDialog
        task={deleting}
        onCancel={() => setDeleting(null)}
        onDelete={onDelete}
      />
    );
  return (
    <Modal
      title={
        task
          ? "Aufgabe bearbeiten"
          : duplicate
            ? "Aufgabe duplizieren"
            : "Neue Aufgabe"
      }
      subtitle={
        task
          ? "Eure bisherigen Erledigungen bleiben erhalten."
          : duplicate
            ? "Passe Name und Termin an. Die Kopie startet mit eigenem Verlauf."
            : undefined
      }
      onClose={onClose}
    >
      <form onSubmit={submit} className="task-form">
        <fieldset disabled={busy}>
          <FormField
            title="Was steht an?"
            help="Ein kurzer Name für die Aufgabe. Daraus kann die App einen passenden Bereich vorschlagen."
          >
            <input
              autoFocus
              data-dialog-autofocus
              required
              maxLength={200}
              placeholder="z. B. Bettwäsche wechseln"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </FormField>
          <div className="form-grid">
            <FormField
              title="Bereich"
              help="Gruppiert Aufgaben nach Thema. Die automatische Auswahl schlägt anhand des Namens einen Bereich vor. Bei „Finanzen und Verträge“ erscheinen die zusätzlichen Vertragsfelder."
            >
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setCategoryTouched(true);
                  setContractEnabled(
                    snapshot.categories.find(
                      (c) => c.id === Number(e.target.value),
                    )?.name === "Finanzen und Verträge",
                  );
                }}
              >
                <option value="">Automatisch / ohne Kategorie</option>
                {snapshot.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField
              title="Zuständig"
              help="Organisatorische Zuordnung zu einer Person. Gemeinsam / egal bedeutet ohne feste Zuständigkeit. Beide Personen können die Aufgabe weiterhin erledigen."
            >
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
            </FormField>
          </div>
          {contractSection && (
            <div className="choice-field">
              <label className="important-toggle">
                <input
                  type="checkbox"
                  checked={contractEnabled}
                  onChange={(e) => setContractEnabled(e.target.checked)}
                />
                Vertragsdaten und Kündigungserinnerung
              </label>
              <FieldHelp label="Vertragsdaten und Kündigungserinnerung">
                Aktiviert die Berechnung aus Vertragsbeginn, Mindestlaufzeit und
                Kündigungsfrist. Ohne Haken ist es eine normale Aufgabe im
                Bereich Finanzen und Verträge.
              </FieldHelp>
            </div>
          )}
          {contractMode && (
            <div className="contract-fields">
              <FormField
                title="Anbieter"
                help="Optional: der Anbieter eures Vertrags. Er wird in der Aufgabe und in den Vertragsdetails angezeigt."
              >
                <input
                  maxLength={200}
                  value={contract.supplier}
                  placeholder="z. B. euer Stromanbieter"
                  onChange={(e) =>
                    setContract({ ...contract, supplier: e.target.value })
                  }
                />
              </FormField>
              <FormField
                title="Vertragsbeginn"
                help="Der erste Tag der vereinbarten Mindestlaufzeit. Zusammen mit der Laufzeit wird daraus die erste Kündigungsmöglichkeit berechnet."
              >
                <input
                  type="date"
                  required={!contract.end_date}
                  min="1900-01-01"
                  value={contract.start_date || ""}
                  onChange={(e) =>
                    setContract({
                      ...contract,
                      start_date: e.target.value || null,
                      minimum_term: contract.minimum_term ?? 12,
                    })
                  }
                />
              </FormField>
              <div className="form-grid">
                <FormField
                  title="Mindestlaufzeit"
                  help="Wie lange der Vertrag mindestens läuft. Danach gilt er weiter als laufend; er endet nicht automatisch."
                >
                  <input
                    type="number"
                    required={!!contract.start_date}
                    min={1}
                    max={1200}
                    value={contract.minimum_term ?? ""}
                    onChange={(e) =>
                      setContract({
                        ...contract,
                        minimum_term: e.target.value
                          ? Number(e.target.value)
                          : null,
                      })
                    }
                  />
                </FormField>
                <FormField
                  title="Einheit der Mindestlaufzeit"
                  help="Wählt, ob die Mindestlaufzeit in Monaten oder Jahren angegeben wird. Kurze Monate und Schaltjahre werden berücksichtigt."
                >
                  <select
                    value={contract.minimum_term_unit || "month"}
                    onChange={(e) =>
                      setContract({
                        ...contract,
                        minimum_term_unit: e.target
                          .value as Contract["minimum_term_unit"],
                      })
                    }
                  >
                    <option value="month">Monate</option>
                    <option value="year">Jahre</option>
                  </select>
                </FormField>
              </div>
              {!contract.start_date && contract.end_date && (
                <FormField
                  title="Ende der Mindestlaufzeit (bisher gespeichert)"
                  help="Übernommener Termin einer älteren Vertragsaufgabe. Er bleibt gültig, bis du Vertragsbeginn und Mindestlaufzeit ergänzt."
                >
                  <input
                    type="date"
                    required
                    value={contract.end_date}
                    onChange={(e) =>
                      setContract({ ...contract, end_date: e.target.value })
                    }
                  />
                  <span className="field-hint">
                    Der bisherige Termin bleibt erhalten. Ergänze den Beginn und
                    die Laufzeit, um ihn daraus zu berechnen.
                  </span>
                </FormField>
              )}
              <div className="form-grid">
                <FormField
                  title="Kündigungsfrist"
                  help="Die in eurem Vertrag vereinbarte Frist. Sie wird vom Ende der Mindestlaufzeit abgezogen, um den spätesten Termin für die erste Kündigungsmöglichkeit zu berechnen."
                >
                  <input
                    type="number"
                    required
                    min={0}
                    max={3650}
                    value={contract.notice_period}
                    onChange={(e) =>
                      setContract({
                        ...contract,
                        notice_period: Number(e.target.value),
                      })
                    }
                  />
                </FormField>
                <FormField
                  title="Einheit der Kündigungsfrist"
                  help="Gebt die Kündigungsfrist in Tagen oder Kalendermonaten an, wie sie im Vertrag steht."
                >
                  <select
                    value={contract.notice_unit}
                    onChange={(e) =>
                      setContract({
                        ...contract,
                        notice_unit: e.target.value as Contract["notice_unit"],
                      })
                    }
                  >
                    <option value="day">Tage</option>
                    <option value="month">Monate</option>
                  </select>
                </FormField>
              </div>
              <FormField
                title="Wie viele Tage vor der Kündigungsfrist erinnern?"
                help="So viele Tage vor dem berechneten Kündigungstermin wird die Vertragsprüfung fällig. Beispiel: 28 bedeutet vier Wochen Zeit zum Prüfen oder Wechseln."
              >
                <input
                  type="number"
                  required
                  min={0}
                  max={365}
                  value={contract.reminder_days}
                  onChange={(e) =>
                    setContract({
                      ...contract,
                      reminder_days: Number(e.target.value),
                    })
                  }
                />
              </FormField>
              {minimumTermEnd && (
                <p className="field-hint">
                  Mindestlaufzeit bis:{" "}
                  <strong>{dateLabel(minimumTermEnd, true)}</strong>
                </p>
              )}
              {contractDeadline && (
                <p className="field-hint">
                  Kündigung zur ersten Möglichkeit bis:{" "}
                  <strong>{dateLabel(contractDeadline, true)}</strong>
                </p>
              )}
              <p className="field-hint">
                Der Vertrag läuft nach der Mindestlaufzeit weiter. Die einmalige
                Erinnerung hilft beim rechtzeitigen Prüfen oder Wechseln.
              </p>
            </div>
          )}
          {!contractMode && (
            <>
              <FormField
                title="Wie wird der nächste Termin berechnet?"
                help="Nach der letzten Erledigung: Der Abstand beginnt mit dem tatsächlichen Erledigungsdatum. Nach festem Kalender: Der ursprüngliche Rhythmus bleibt bestehen. Einmalige Aufgabe: Nach dem Erledigen ist sie abgeschlossen."
              >
                <select
                  value={rule.kind}
                  onChange={(e) =>
                    changeRule({
                      kind: e.target.value as Rule["kind"],
                      relative: false,
                    })
                  }
                >
                  <option value="completion">
                    Nach der letzten Erledigung
                  </option>
                  <option value="fixed">Nach festem Kalender</option>
                  <option value="once">Einmalige Aufgabe</option>
                </select>
              </FormField>
              {rule.kind === "once" && (
                <div className="field-label">
                  <span>Termin wählen</span>
                  <FieldHelp label="Terminart">
                    An einem Datum nutzt einen festen Tag. Nach einem Zeitraum
                    addiert den gewählten Abstand zum Ausgangsdatum.
                  </FieldHelp>
                </div>
              )}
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
                  <FieldHelp label="Wiederholungsabstand">
                    Zahl und Einheit bilden den Abstand, zum Beispiel alle 2
                    Wochen. Bei einer einmaligen Aufgabe wird dieser Zeitraum
                    zum Ausgangsdatum addiert.
                  </FieldHelp>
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
              <FormField
                title={
                  rule.kind === "once" && rule.relative
                    ? "Ausgangsdatum (z. B. Vertragsabschluss)"
                    : rule.kind === "fixed"
                      ? "Startdatum des festen Rhythmus"
                      : "Erstes Fälligkeitsdatum"
                }
                help="Startpunkt für die Terminberechnung. Beim festen Kalender legt dieses Datum den Rhythmus fest. Bei einer einmaligen Aufgabe nach einem Zeitraum wird der gewählte Abstand zu diesem Ausgangsdatum addiert."
              >
                <input
                  type="date"
                  required
                  value={rule.anchor}
                  onChange={(e) => changeRule({ anchor: e.target.value })}
                />
              </FormField>
              {rule.kind === "fixed" && rule.unit === "week" && (
                <FormField
                  title="Wochentag"
                  help="Legt den Wochentag für den festen Wochenrhythmus fest. Der nächste Termin wird passend zu diesem Tag berechnet."
                >
                  <select
                    value={new Date(rule.anchor + "T12:00:00").getDay()}
                    onChange={(e) => {
                      const current = new Date(
                        rule.anchor + "T12:00:00",
                      ).getDay();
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
                </FormField>
              )}
              <p className="field-hint">
                <Info size={15} />
                {rule.kind === "completion"
                  ? "Der Abstand beginnt mit der tatsächlichen Erledigung neu."
                  : rule.kind === "fixed"
                    ? "Der Kalender-Rhythmus bleibt auch bei späterer Erledigung erhalten. Kurze Monate: letzter Monatstag."
                    : "Nach der Erledigung ist diese Aufgabe abgeschlossen."}
              </p>
            </>
          )}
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
              <FormField
                title="Notizen"
                help="Optionale Hinweise, die in den Aufgabendetails erscheinen."
              >
                <textarea
                  rows={3}
                  maxLength={10000}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Was hilft euch bei dieser Aufgabe?"
                />
              </FormField>
              <div className="form-grid">
                <div className="choice-field">
                  <label className="important-toggle">
                    <input
                      type="checkbox"
                      checked={priority === "high"}
                      onChange={(e) =>
                        setPriority(e.target.checked ? "high" : "normal")
                      }
                    />
                    Als wichtig markieren
                  </label>
                  <FieldHelp label="Wichtig">
                    Markiert die Aufgabe mit !!! hinter dem Namen und ! in der
                    Zeitleiste. Überfällige wichtige Aufgaben werden kräftiger
                    rot hervorgehoben.
                  </FieldHelp>
                </div>
                {!contractMode && (
                  <FormField
                    title="Vorlauf in Tagen"
                    help="So viele Tage vor der Fälligkeit erscheint die Aufgabe unter Demnächst. Bei 7 Tagen Vorlauf wird eine am 20. fällige Aufgabe ab dem 13. angezeigt. Die Fälligkeit und die Farben ändern sich dadurch nicht. 0 bedeutet: erst am Fälligkeitstag hervorheben."
                  >
                    <input
                      type="number"
                      min="0"
                      max="365"
                      required
                      value={lead}
                      onChange={(e) => setLead(Number(e.target.value))}
                    />
                  </FormField>
                )}
              </div>
              {!task && !contractMode && (
                <FormField
                  title="Zuletzt erledigt (optional)"
                  help="Trägt beim Anlegen eine frühere Erledigung in den Verlauf ein. Bei Nach der letzten Erledigung wird der nächste Termin aus diesem Datum und dem Intervall berechnet."
                >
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
                </FormField>
              )}
              {!contractMode && (
                <FormField
                  title={
                    task
                      ? "Aktuelle Fälligkeit neu festlegen"
                      : "Abweichende erste Fälligkeit (optional)"
                  }
                  help="Überschreibt den berechneten ersten Termin für diese Aufgabe. Das gewählte Intervall bleibt erhalten. Leer lassen, um die automatische Berechnung zu nutzen. Beim Bearbeiten wird stattdessen die aktuelle Fälligkeit neu festgelegt."
                >
                  <input
                    type="date"
                    value={due}
                    onChange={(e) => setDue(e.target.value)}
                  />
                </FormField>
              )}
            </div>
          )}
          <div className="date-preview">
            <CalendarDays size={20} />
            <div>
              <span>
                {contractMode ? "Erinnerung ab" : "Nächste Fälligkeit"}
              </span>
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
          {task && (
            <button
              type="button"
              className="button danger"
              disabled={busy}
              onClick={() => setDeleting(task)}
            >
              <Trash2 size={17} /> Aufgabe löschen
            </button>
          )}
        </fieldset>
      </form>
    </Modal>
  );
}
