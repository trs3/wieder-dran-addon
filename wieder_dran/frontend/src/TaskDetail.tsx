import DeleteTaskDialog from "./DeleteTaskDialog";
import { useEffect, useId, useState } from "react";
import {
  Archive,
  CalendarClock,
  Check,
  ChevronRight,
  Copy,
  FastForward,
  Ellipsis,
  Trash2,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  UserRound,
} from "lucide-react";
import {
  api,
  dateLabel,
  errorMessage,
  eventNames,
  plusDays,
  post,
  ruleLabel,
} from "./api";
import { ImportantMark, Modal } from "./UI";
import type { JournalEvent, Snapshot, Task } from "./types";

export type TaskAction =
  | "complete"
  | "snooze"
  | "skip"
  | "pause"
  | "resume"
  | "archive"
  | "unarchive";
export function ActionDialog({
  task,
  action,
  snapshot,
  onClose,
  onAction,
}: {
  task: Task;
  action: TaskAction;
  snapshot: Snapshot;
  onClose: () => void;
  onAction: (
    task: Task,
    action: TaskAction,
    date?: string,
    member?: number,
  ) => Promise<void>;
}) {
  const [date, setDate] = useState(
    action === "snooze" ? plusDays(snapshot.today, 1) : snapshot.today,
  );
  const [member, setMember] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const alreadyCompleted =
    action === "complete" && task.completed_today && date === snapshot.today;
  const titles: Record<TaskAction, string> = {
    complete: "Aufgabe erledigen",
    snooze: "Ein bisschen später.",
    skip: "Diesen Termin überspringen?",
    pause: "Aufgabe pausieren?",
    resume: "Wieder aufnehmen?",
    archive: "Aufgabe archivieren?",
    unarchive: "Aus dem Archiv holen?",
  };
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onAction(task, action, date, member ? Number(member) : undefined);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={titles[action]} subtitle={task.title} onClose={onClose}>
      <form className="task-form" onSubmit={submit}>
        <fieldset disabled={busy}>
          {action === "complete" && (
            <>
              <label>
                Erledigt am
                <input
                  type="date"
                  required
                  max={snapshot.today}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
              <label>
                Wer hat es erledigt?
                <select
                  value={member}
                  onChange={(e) => setMember(e.target.value)}
                >
                  <option value="">Keine Angabe</option>
                  {snapshot.members.map((m) => (
                    <option value={m.id} key={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          {action === "snooze" && (
            <>
              <div className="snooze-options">
                {[
                  [1, "Morgen"],
                  [3, "In 3 Tagen"],
                  [7, "In 1 Woche"],
                ].map(([n, label]) => (
                  <button
                    type="button"
                    key={n}
                    className={
                      date === plusDays(snapshot.today, Number(n))
                        ? "selected"
                        : ""
                    }
                    onClick={() => setDate(plusDays(snapshot.today, Number(n)))}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label>
                Neues Datum
                <input
                  required
                  type="date"
                  min={plusDays(snapshot.today, 1)}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
              <p className="field-hint">
                Nur diese Fälligkeit wird verschoben. Der feste Rhythmus bleibt
                erhalten.
              </p>
            </>
          )}
          {action === "skip" && (
            <p>
              Dieser Termin zählt nicht als Erledigung.{" "}
              {task.rule.kind === "once"
                ? "Die einmalige Aufgabe wird abgeschlossen."
                : "Wir berechnen den nächsten regulären Termin."}
            </p>
          )}
          {action === "pause" && (
            <p>
              Die Aufgabe erscheint bis zur Reaktivierung nur noch in der
              Aufgabenverwaltung. Ihre Fälligkeit und der Verlauf bleiben
              erhalten.
            </p>
          )}
          {action === "resume" && (
            <p>
              Die bisherige Fälligkeit wird wieder angezeigt. Ein vergangener
              Termin erscheint als überfällig.
            </p>
          )}
          {(action === "archive" || action === "unarchive") && (
            <p>
              Die Aufgabe und ihr vollständiger Verlauf bleiben gespeichert.
              Archivierte Aufgaben findest du über den Statusfilter.
            </p>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {alreadyCompleted && (
            <p role="status">
              Heute bereits erledigt. Wähle für einen Nachtrag einen anderen
              Tag.
            </p>
          )}
          <button
            className="button primary full"
            disabled={busy || alreadyCompleted}
          >
            {busy
              ? "Wird gespeichert …"
              : action === "complete"
                ? "Als erledigt speichern"
                : action === "snooze"
                  ? "Verschieben"
                  : titles[action].replace("?", "")}
          </button>
        </fieldset>
      </form>
    </Modal>
  );
}

export default function TaskDetail({
  id,
  snapshot,
  onDelete,
  onClose,
  onEdit,
  onDuplicate,
  onAction,
  onChanged,
  onError,
}: {
  id: number;
  snapshot: Snapshot;
  onDelete: (task: Task) => Promise<void>;
  onClose: () => void;
  onEdit: (t: Task) => void;
  onDuplicate: (t: Task) => void;
  onAction: (t: Task, a: TaskAction) => void;
  onChanged: () => Promise<void>;
  onError: (e: unknown) => void;
}) {
  const [task, setTask] = useState<Task | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const actionsId = useId();
  const [error, setError] = useState("");
  const [correcting, setCorrecting] = useState<JournalEvent | null>(null);
  const [correctDate, setCorrectDate] = useState("");
  const [reason, setReason] = useState("");
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    api<Task>(`/tasks/${id}`)
      .then((t) => {
        if (alive) setTask(t);
      })
      .catch((e) => {
        if (alive) setError(errorMessage(e));
      });
    return () => {
      alive = false;
    };
  }, [id, snapshot]);
  async function revise(item: JournalEvent, undo: boolean, date?: string) {
    if (!task) return;
    setBusy(true);
    setError("");
    try {
      const updated = await post<Task>(
        `/tasks/${id}/events/${item.id}/revisions`,
        { version: task.version, undo, date, reason },
      );
      setTask(updated);
      setCorrecting(null);
      setReason("");
      await onChanged();
    } catch (e) {
      setError(errorMessage(e));
      onError(e);
    } finally {
      setBusy(false);
    }
  }
  const actionable = task && !task.archived && !task.paused && !!task.due_date;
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
      bodyClassName="task-detail-body"
      title={
        task ? (
          <>
            {task.title} {task.priority === "high" && <ImportantMark />}
          </>
        ) : (
          "Aufgabe wird geladen …"
        )
      }
      subtitle={task?.category_name || undefined}
      headerActions={
        <>
          <button
            className="icon-button"
            disabled={!task || busy}
            onClick={() => task && onEdit(task)}
            aria-label="Bearbeiten"
            title="Bearbeiten"
          >
            <Pencil size={20} />
          </button>
          <button
            className="icon-button"
            aria-label="Weitere Aktionen"
            title="Weitere Aktionen"
            aria-expanded={actionsOpen}
            aria-controls={actionsId}
            disabled={!task || busy}
            onClick={() => setActionsOpen((open) => !open)}
          >
            <Ellipsis size={20} />
          </button>
        </>
      }
      onClose={onClose}
    >
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {task && (
        <>
          {actionable && (
            <button
              className="button primary full detail-complete"
              onClick={() => onAction(task, "complete")}
            >
              <Check size={18} />
              An anderem Tag erledigt
            </button>
          )}
          {actionsOpen && (
            <div
              className="detail-actions detail-edit-actions"
              id={actionsId}
              role="group"
              aria-label="Aufgabe verwalten"
            >
              {actionable && (
                <>
                  <button
                    className="button secondary"
                    onClick={() => onAction(task, "snooze")}
                  >
                    <CalendarClock size={18} />
                    Verschieben
                  </button>
                  <button
                    className="button subtle"
                    onClick={() => onAction(task, "skip")}
                  >
                    <FastForward size={17} />
                    Überspringen
                  </button>
                </>
              )}
              <button
                className="button subtle"
                onClick={() => onDuplicate(task)}
              >
                <Copy size={17} />
                Duplizieren
              </button>
              {!task.archived && task.due_date && (
                <button
                  className="button subtle"
                  onClick={() =>
                    onAction(task, task.paused ? "resume" : "pause")
                  }
                >
                  {task.paused ? <Play size={17} /> : <Pause size={17} />}{" "}
                  {task.paused ? "Reaktivieren" : "Pausieren"}
                </button>
              )}
              <button
                className="button subtle"
                onClick={() =>
                  onAction(task, task.archived ? "unarchive" : "archive")
                }
              >
                <Archive size={17} />
                {task.archived ? "Aus Archiv holen" : "Archivieren"}
              </button>
              <button
                type="button"
                className="button danger"
                disabled={busy}
                onClick={() => setDeleting(task)}
              >
                <Trash2 size={17} /> Aufgabe löschen
              </button>
            </div>
          )}
          <div className="detail-rule">
            <span>
              {task.contract ? "Vertrag prüfen" : ruleLabel(task.rule)}
            </span>
            <small>
              {task.rule.kind === "completion"
                ? "Nach tatsächlicher Erledigung"
                : task.rule.kind === "fixed"
                  ? "Fester Kalenderrhythmus"
                  : "Einmalige Aufgabe"}
            </small>
          </div>
          {task.contract && (
            <section className="contract-fields" aria-label="Vertragsdaten">
              {task.contract.supplier && (
                <p>
                  Anbieter: <strong>{task.contract.supplier}</strong>
                </p>
              )}
              {task.contract.start_date && (
                <p>
                  Vertragsbeginn:{" "}
                  <strong>{dateLabel(task.contract.start_date, true)}</strong>
                </p>
              )}
              {task.contract.minimum_term && (
                <p>
                  Mindestlaufzeit:{" "}
                  <strong>
                    {task.contract.minimum_term}{" "}
                    {task.contract.minimum_term_unit === "year"
                      ? "Jahr(e)"
                      : "Monat(e)"}
                  </strong>
                </p>
              )}
              <p>
                Mindestlaufzeit bis:{" "}
                <strong>{dateLabel(task.contract.end_date, true)}</strong>
              </p>
              <p>
                Kündigungsfrist:{" "}
                <strong>
                  {task.contract.notice_period}{" "}
                  {task.contract.notice_unit === "month"
                    ? "Monat(e)"
                    : "Tag(e)"}
                </strong>
              </p>
              <p>
                Kündigung zur ersten Möglichkeit bis:{" "}
                <strong>{dateLabel(task.contract_deadline, true)}</strong>
              </p>
              <p>
                Erinnerung ab:{" "}
                <strong>{dateLabel(task.contract_reminder_date, true)}</strong>
              </p>
              <p className="field-hint">
                Der Vertrag endet damit nicht automatisch. Nach einem Wechsel
                oder einer Verlängerung über „Bearbeiten“ den neuen
                Vertragsbeginn und die Laufzeit eintragen. Die Prüfung wird dann
                erneut fällig.
              </p>
            </section>
          )}
          {task.notes && <p className="detail-notes">{task.notes}</p>}
          <div className="detail-facts">
            <div>
              <span>Nächste Fälligkeit</span>
              <strong>
                {task.due_date
                  ? dateLabel(task.due_date, true)
                  : "Abgeschlossen"}
              </strong>
            </div>
            <div>
              <span>Zuletzt erledigt</span>
              <strong>{dateLabel(task.last_completed)}</strong>
            </div>
            <div>
              <span>Erledigungen</span>
              <strong>{task.completion_count}</strong>
            </div>
            <div>
              <span>Zuständig</span>
              <strong>
                <UserRound size={14} />
                {task.member_name || "Gemeinsam"}
              </strong>
            </div>
          </div>
          {task.scheduled_date !== task.due_date && task.due_date && (
            <p className="field-hint">
              Regulärer Termin: {dateLabel(task.scheduled_date)} · aktuell
              verschoben
            </p>
          )}
          <div className="section-heading detail-history-heading">
            <h3>Der Verlauf</h3>
            <span className="count">{task.events?.length || 0}</span>
          </div>
          <ol className="event-list">
            {task.events?.map((item) => (
              <li key={item.id} className={item.undone ? "undone" : ""}>
                <span className={`event-dot ${item.kind}`}>
                  <Check size={12} />
                </span>
                <div className="event-content">
                  <strong>
                    {eventNames[item.kind] || item.kind}
                    {item.undone ? " · zurückgenommen" : ""}
                  </strong>
                  <span>
                    {dateLabel(
                      item.payload.date ||
                        item.payload.due_date ||
                        item.created_at.slice(0, 10),
                      true,
                    )}
                    {item.payload.member_id
                      ? ` · ${snapshot.members.find((m) => m.id === item.payload.member_id)?.name || "Person"}`
                      : ""}
                  </span>
                  {item.revision_id && (
                    <small>
                      Korrigiert · Original und {item.revisions?.length || 1}{" "}
                      Revision(en) gespeichert
                    </small>
                  )}
                  {item.revision_id &&
                    typeof item.original_payload?.date === "string" && (
                      <small>
                        Ursprüngliches Datum:{" "}
                        {dateLabel(item.original_payload.date, true)}
                      </small>
                    )}
                  {item.revisions?.map((r) => (
                    <small key={r.id}>
                      Revision {r.id} vom {dateLabel(r.created_at.slice(0, 10))}
                      :{" "}
                      {r.payload.undo
                        ? "zurückgenommen"
                        : r.payload.date
                          ? dateLabel(r.payload.date, true)
                          : "wiederhergestellt"}
                      {r.reason ? ` · ${r.reason}` : ""}
                    </small>
                  ))}
                  {item.kind !== "created" && item.kind !== "rule_change" && (
                    <div className="event-controls">
                      <button
                        disabled={busy}
                        className="text-button"
                        onClick={() => void revise(item, !item.undone)}
                      >
                        <RotateCcw size={12} />
                        {item.undone ? "Wiederherstellen" : "Rückgängig"}
                      </button>
                      {["complete", "skip", "snooze"].includes(item.kind) &&
                        !item.undone && (
                          <button
                            className="text-button"
                            onClick={() => {
                              setCorrecting(item);
                              setCorrectDate(
                                item.payload.date || snapshot.today,
                              );
                              setReason("");
                            }}
                          >
                            Datum korrigieren
                            <ChevronRight size={12} />
                          </button>
                        )}
                    </div>
                  )}
                  {correcting?.id === item.id && (
                    <form
                      className="correction-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void revise(item, false, correctDate);
                      }}
                    >
                      <label>
                        Richtiges Datum
                        <input
                          required
                          type="date"
                          value={correctDate}
                          max={
                            item.kind === "complete"
                              ? snapshot.today
                              : undefined
                          }
                          onChange={(e) => setCorrectDate(e.target.value)}
                        />
                      </label>
                      <label>
                        Grund (optional)
                        <input
                          value={reason}
                          maxLength={500}
                          onChange={(e) => setReason(e.target.value)}
                        />
                      </label>
                      <button disabled={busy} className="button primary small">
                        Korrektur speichern
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => setCorrecting(null)}
                      >
                        Abbrechen
                      </button>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </Modal>
  );
}
