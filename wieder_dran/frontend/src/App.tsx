import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  House,
  LayoutList,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  Repeat2,
  Settings2,
  WifiOff,
  X,
  History as HistoryIcon,
} from "lucide-react";
import { api, ApiError, dateLabel, errorMessage, post, setCsrf } from "./api";
import type { Task } from "./types";
import TaskForm, { type Preset } from "./TaskForm";
import TaskDetail, { ActionDialog, type TaskAction } from "./TaskDetail";
import Planning from "./Planning";
import History from "./History";
import Settings from "./Settings";
import TasksView from "./TasksView";
import { CompletionCelebration } from "./CompletionCelebration";
import { useHousehold } from "./hooks/useHousehold";
import { useTaskFilters } from "./hooks/useTaskFilters";

type Tab = "today" | "plan" | "tasks" | "history";
const nav = [
  { id: "today" as const, label: "Heute", icon: House },
  { id: "plan" as const, label: "Planung", icon: CalendarDays },
  { id: "tasks" as const, label: "Aufgaben", icon: LayoutList },
  { id: "history" as const, label: "Verlauf", icon: HistoryIcon },
];
interface Toast {
  message: string;
  undo?: () => Promise<void>;
}

function Brand({ onHome }: { onHome?: () => void }) {
  const contents = (
    <>
      <span className="brand-mark">
        <Repeat2 size={25} strokeWidth={2} />
      </span>
      <span>
        wieder dran<span className="brand-punctuation">!</span>
      </span>
    </>
  );
  return onHome ? (
    <button
      type="button"
      className="brand brand-home"
      onClick={onHome}
      aria-label="Zur Startseite"
    >
      {contents}
    </button>
  ) : (
    <div className="brand">{contents}</div>
  );
}
function Login({ onLogin }: { onLogin: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await post<{ csrf: string }>("/login", { password });
      setCsrf(r.csrf);
      onLogin();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login-page">
      <main className="login-main">
        <div className="mobile-brand">
          <Brand />
        </div>
        <div className="login-box">
          <span className="login-icon">
            <House size={26} strokeWidth={1.5} />
          </span>
          <h2>Schön, dass ihr da seid.</h2>
          <p>Meldet euch mit eurem Haushaltspasswort an.</p>
          <form className="task-form" onSubmit={submit}>
            <label>
              Haushaltspasswort
              <input
                autoFocus
                type="password"
                autoComplete="current-password"
                required
                maxLength={1024}
                placeholder="Euer Passwort"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <button className="button primary full" disabled={busy}>
              {busy ? (
                <LoaderCircle size={18} className="spin" />
              ) : (
                <>
                  Zu euren Aufgaben
                  <ArrowRight size={18} />
                </>
              )}
            </button>
          </form>
          <p className="login-note">
            <LockKeyhole size={13} />
            Privat, sicher und nur für euch.
          </p>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  const taskFilters = useTaskFilters();
  const [tab, setTab] = useState<Tab>("today");
  const [toast, setToast] = useState<Toast | null>(null);
  const [form, setForm] = useState<{
    task?: Task;
    duplicate?: Task;
    preset?: Preset;
  } | null>(null);
  const [detail, setDetail] = useState<number | null>(null);
  const [action, setAction] = useState<{ task: Task; kind: TaskAction } | null>(
    null,
  );
  const [settings, setSettings] = useState(false);
  const [completing, setCompleting] = useState<Map<number, Task>>(new Map());
  const [celebration, setCelebration] = useState(0);
  const [pending, setPending] = useState<Set<number>>(new Set());

  const resetDialogs = useCallback(() => {
    setCompleting(new Map());
    setCelebration(0);
    setSettings(false);
    setForm(null);
    setDetail(null);
    setAction(null);
    setToast(null);
  }, []);
  const showError = useCallback((error: unknown) => {
    setToast({ message: errorMessage(error) });
  }, []);
  const {
    signed,
    snapshot,
    syncing,
    connected,
    refresh,
    logout,
    setSigned,
    setConnected,
  } = useHousehold(resetDialogs, showError);
  const handleError = useCallback(
    (e: unknown) => {
      setToast({ message: errorMessage(e) });
      if (e instanceof ApiError) {
        if (e.status === 409) void refresh().catch(() => {});
        if (e.status === 401) logout();
        if (e.status === 0) setConnected(false);
      }
    },
    [refresh, logout],
  );
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.undo ? 14000 : 6500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const theme = snapshot?.settings.theme || "system";
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme = theme;
      const dark = theme === "dark" || (theme === "system" && media.matches);
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", dark ? "#23232b" : "#f5f4f8");
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [snapshot?.settings.theme]);

  async function deleteTask(task: Task) {
    try {
      await api(`/tasks/${task.id}?version=${task.version}`, {
        method: "DELETE",
      });
    } catch (error) {
      handleError(error);
      throw error;
    }
    setDetail(null);
    setForm(null);
    setToast({ message: "Aufgabe gelöscht." });
    await refresh().catch(handleError);
  }
  async function doAction(
    task: Task,
    kind: TaskAction,
    date?: string,
    person?: number,
  ) {
    if (pending.has(task.id)) return;
    setPending((prev) => new Set(prev).add(task.id));
    try {
      const r = await post<{ task: Task; event_id: number }>(
        `/tasks/${task.id}/actions`,
        { version: task.version, action: kind, date, member_id: person },
      );
      const completingToday =
        kind === "complete" && (!date || date === snapshot?.today);
      const animate =
        completingToday &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (animate) setCompleting((prev) => new Map(prev).set(task.id, task));
      // Preserve the old card while the confirmed completion animates, even if
      // a background refresh arrives before this refresh finishes.
      const [updated] = await Promise.all([
        refresh(),
        animate
          ? new Promise<void>((resolve) => setTimeout(resolve, 600))
          : Promise.resolve(),
      ]);
      if (
        completingToday &&
        task.days_until !== null &&
        task.days_until <= 0 &&
        updated &&
        !updated.tasks.some(
          (item) =>
            !item.paused &&
            !item.archived &&
            item.days_until !== null &&
            item.days_until <= 0,
        ) &&
        animate
      )
        setCelebration((value) => value + 1);
      const names: Record<TaskAction, string> = {
        complete: r.task.due_date
          ? `Erledigt! Wieder fällig am ${dateLabel(r.task.due_date, true)}.`
          : "Erledigt! Eine Sache weniger.",
        snooze: `Verschoben auf ${dateLabel(r.task.due_date, true)}.`,
        skip: "Termin übersprungen.",
        pause: "Aufgabe pausiert.",
        resume: "Aufgabe wieder aktiv.",
        archive: "Aufgabe archiviert.",
        unarchive: "Aufgabe aus dem Archiv geholt.",
      };
      setToast({
        message: names[kind],
        undo: async () => {
          await post(`/tasks/${task.id}/events/${r.event_id}/revisions`, {
            version: r.task.version,
            undo: true,
            reason: "Schnellrücknahme",
          });
          await refresh();
          setToast({ message: "Rückgängig gemacht." });
        },
      });
    } catch (e) {
      handleError(e);
      throw e;
    } finally {
      setCompleting((prev) => {
        const next = new Map(prev);
        next.delete(task.id);
        return next;
      });
      setPending((prev) => {
        const next = new Set(prev);
        next.delete(task.id);
        return next;
      });
    }
  }
  function switchTab(next: Tab) {
    setTab(next);
    taskFilters.reset();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  if (signed === null)
    return (
      <div className="boot-screen">
        <Brand />
        <LoaderCircle className="spin" />
        <p>Euer Alltag wird sortiert …</p>
      </div>
    );
  if (!signed)
    return (
      <>
        <Login onLogin={() => setSigned(true)} />
        {toast && (
          <div className="toast" role="status">
            {toast.message}
            <button
              className="icon-button"
              onClick={() => setToast(null)}
              aria-label="Meldung schließen"
            >
              <X size={17} />
            </button>
          </div>
        )}
      </>
    );
  if (!snapshot)
    return (
      <div className="boot-screen">
        <Brand />
        <p>
          {connected
            ? "Eure Aufgaben werden geladen …"
            : "Der Server ist gerade nicht erreichbar."}
        </p>
        <button
          className="button secondary"
          onClick={() => void refresh().catch(handleError)}
        >
          Erneut laden
        </button>
      </div>
    );
  const openCount = snapshot.tasks.filter(
    (task) => task.status === "overdue" || task.status === "today",
  ).length;
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand onHome={() => switchTab("today")} />
        <div className="workspace-label">UNSER ZUHAUSE</div>
        <nav aria-label="Hauptnavigation">
          {nav.map((n) => (
            <button
              key={n.id}
              className={`nav-item ${tab === n.id ? "active" : ""}`}
              onClick={() => switchTab(n.id)}
              aria-current={tab === n.id ? "page" : undefined}
            >
              <n.icon size={20} />
              {n.label}
              {n.id === "today" && openCount > 0 && (
                <span className="nav-count">{openCount}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => setSettings(true)}>
            <Settings2 size={19} />
            Einstellungen
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="mobile-brand">
            <Brand onHome={() => switchTab("today")} />
          </div>
          <span className="breadcrumb">
            Unser Zuhause
            <ChevronRight size={13} />
            <strong>{nav.find((n) => n.id === tab)?.label}</strong>
          </span>
          <div className="topbar-right">
            <button
              className={`sync-indicator ${!connected ? "disconnected" : ""}`}
              onClick={() => void refresh().catch(handleError)}
              aria-label="Aufgaben aktualisieren"
            >
              {syncing ? (
                <RefreshCw size={13} className="spin" />
              ) : connected ? (
                <span className="status-dot" />
              ) : (
                <WifiOff size={13} />
              )}
              <span>
                {!connected
                  ? "Offline"
                  : syncing
                    ? "Aktualisiert …"
                    : "Alles auf dem neuesten Stand"}
              </span>
            </button>
            <button
              className="household-avatars"
              onClick={() => setSettings(true)}
              aria-label="Haushaltsmitglieder und Einstellungen"
            >
              {snapshot.members.map((m) => (
                <span key={m.id} title={m.name}>
                  {m.name.charAt(0).toUpperCase()}
                </span>
              ))}
            </button>
          </div>
        </header>
        <main id="main-content" className="main-content">
          {!connected && (
            <div className="offline-banner" role="alert">
              <WifiOff size={18} />
              <span>
                Keine Serververbindung. Angezeigte Daten können veraltet sein.
              </span>
              <button
                className="text-button"
                onClick={() => void refresh().catch(handleError)}
              >
                Neu laden
              </button>
            </div>
          )}
          {(tab === "today" || tab === "tasks") && (
            <TasksView
              controls={taskFilters}
              snapshot={
                completing.size
                  ? {
                      ...snapshot,
                      tasks: snapshot.tasks.map(
                        (task) => completing.get(task.id) ?? task,
                      ),
                    }
                  : snapshot
              }
              completing={completing}
              tab={tab}
              connected={connected}
              pending={pending}
              onCreate={(preset) => setForm({ preset })}
              onOpen={setDetail}
              onEdit={(task) => setForm({ task })}
              onComplete={(task) =>
                void doAction(task, "complete").catch(() => {})
              }
            />
          )}
          {tab === "plan" && (
            <Planning snapshot={snapshot} onOpen={setDetail} />
          )}
          {tab === "history" && (
            <History
              snapshot={snapshot}
              onOpen={setDetail}
              onSettings={() => setSettings(true)}
            />
          )}
        </main>
      </div>
      <nav className="bottom-nav" aria-label="Mobile Hauptnavigation">
        {nav.map((n) => (
          <button
            key={n.id}
            onClick={() => switchTab(n.id)}
            className={tab === n.id ? "active" : ""}
            aria-current={tab === n.id ? "page" : undefined}
          >
            <span>
              <n.icon size={22} />
              {n.id === "today" && openCount > 0 && <i />}
            </span>
            {n.label}
          </button>
        ))}
      </nav>
      {form && (
        <TaskForm
          onDelete={deleteTask}
          key={
            form.task
              ? `edit-${form.task.id}`
              : form.duplicate
                ? `copy-${form.duplicate.id}`
                : "new"
          }
          task={form.task}
          duplicate={form.duplicate}
          preset={form.preset}
          snapshot={snapshot}
          onClose={() => setForm(null)}
          onSaved={async () => {
            await refresh();
            setToast({
              message: form.task
                ? "Änderungen gespeichert."
                : form.duplicate
                  ? "Aufgabe dupliziert."
                  : "Aufgabe hinzugefügt.",
            });
          }}
        />
      )}
      {detail !== null && (
        <TaskDetail
          onDelete={deleteTask}
          id={detail}
          snapshot={snapshot}
          onClose={() => setDetail(null)}
          onEdit={(t) => {
            setDetail(null);
            setForm({ task: t });
          }}
          onDuplicate={(t) => {
            setDetail(null);
            setForm({ duplicate: t });
          }}
          onAction={(t, a) => {
            setDetail(null);
            setAction({ task: t, kind: a });
          }}
          onChanged={async () => {
            await refresh();
          }}
          onError={handleError}
        />
      )}
      {action && (
        <ActionDialog
          task={action.task}
          action={action.kind}
          snapshot={snapshot}
          onClose={() => setAction(null)}
          onAction={doAction}
        />
      )}
      {settings && (
        <Settings
          snapshot={snapshot}
          onClose={() => setSettings(false)}
          onChanged={async () => {
            await refresh();
          }}
          onLogout={logout}
        />
      )}
      {celebration > 0 && <CompletionCelebration key={celebration} />}
      {toast && (
        <div className={`toast ${toast.undo ? "success" : ""}`} role="status">
          <span className="toast-icon">
            {toast.undo ? <Check size={18} /> : <Repeat2 size={18} />}
          </span>
          <span>{toast.message}</span>
          {toast.undo && (
            <button
              className="toast-undo"
              onClick={() => {
                const undo = toast.undo;
                setToast(null);
                if (undo) void undo().catch(handleError);
              }}
            >
              Rückgängig
            </button>
          )}
          <button
            className="icon-button"
            onClick={() => setToast(null)}
            aria-label="Meldung schließen"
          >
            <X size={17} />
          </button>
        </div>
      )}
    </div>
  );
}
