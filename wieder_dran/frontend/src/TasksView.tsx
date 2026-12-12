import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  Clock3,
  Plus,
  Search,
  SlidersHorizontal,
  X,
  TriangleAlert,
  Sun,
  ChevronRight,
  CircleCheck,
  Sparkles,
} from "lucide-react";
import type { useTaskFilters } from "./hooks/useTaskFilters";
import type { Snapshot, Task } from "./types";
import { EmptyState, TaskCard } from "./UI";
import { AnimatedCount } from "./AnimatedCount";
import { presets, type Preset } from "./TaskForm";

export default function TasksView({
  controls,
  snapshot,
  tab,
  connected,
  pending,
  completing,
  onCreate,
  onOpen,
  onEdit,
  onComplete,
}: {
  controls: ReturnType<typeof useTaskFilters>;
  snapshot: Snapshot;
  tab: "today" | "tasks";
  connected: boolean;
  pending: Set<number>;
  completing: Map<number, Task>;
  onCreate: (preset?: Preset) => void;
  onOpen: (id: number) => void;
  onEdit: (task: Task) => void;
  onComplete: (task: Task) => void;
}) {
  const {
    query,
    setQuery,
    category,
    setCategory,
    member,
    setMember,
    status,
    setStatus,
    filters,
    setFilters,
    laterOpen,
    setLaterOpen,
    limits,
    setLimits,
  } = controls;
  const [searchOpen, setSearchOpen] = useState(false);
  const searchId = useId();
  const searchInput = useRef<HTMLInputElement>(null);
  const searchToggle = useRef<HTMLButtonElement>(null);
  const searchVisible = tab === "tasks" || searchOpen || !!query;
  useEffect(() => {
    if (tab === "today" && searchOpen) searchInput.current?.focus();
  }, [tab, searchOpen]);
  function closeSearch() {
    setQuery("");
    setLimits({});
    setSearchOpen(false);
    searchToggle.current?.focus();
  }
  const tasks = useMemo(
    () =>
      snapshot?.tasks
        .filter((t) => {
          const text =
            `${t.title} ${t.notes} ${t.category_name || ""}`.toLocaleLowerCase(
              "de",
            );
          return (
            (!query || text.includes(query.toLocaleLowerCase("de"))) &&
            (!category || t.category_id === Number(category)) &&
            (!member ||
              (member === "shared"
                ? t.member_id === null
                : t.member_id === Number(member))) &&
            (tab !== "today" ||
              !["paused", "archived", "completed"].includes(t.status)) &&
            (status === "all" ||
              t.status === status ||
              (status === "active" &&
                !["paused", "archived", "completed"].includes(t.status)))
          );
        })
        .sort(
          (a, b) =>
            (a.due_date || "9999").localeCompare(b.due_date || "9999") ||
            { high: 0, normal: 1, low: 2 }[a.priority] -
              { high: 0, normal: 1, low: 2 }[b.priority] ||
            a.id - b.id,
        ) || [],
    [snapshot, query, category, member, tab, status],
  );

  const active = snapshot.tasks.filter(
    (t) => !t.paused && !t.archived && !!t.due_date,
  );
  const counts = {
    overdue: active.filter((t) => t.days_until! < 0).length,
    today: active.filter((t) => t.days_until === 0).length,
    week: active.filter((t) => t.status === "upcoming").length,
  };
  const filtered = !!(query || category || member || status !== "all");
  const renderTasks = (list: Task[], key: string) => {
    const limit = limits[key] || 30;
    return (
      <>
        <div className="task-list">
          {list.slice(0, limit).map((t) => (
            <TaskCard
              key={t.id}
              task={t}
              completing={completing.has(t.id)}
              pending={pending.has(t.id) || !connected}
              onOpen={() => onOpen(t.id)}
              onEdit={() => onEdit(t)}
              onComplete={() => onComplete(t)}
            />
          ))}
        </div>
        {list.length > limit && (
          <button
            className="text-button load-more"
            onClick={() =>
              setLimits((prev) => ({ ...prev, [key]: limit + 30 }))
            }
          >
            {list.length - limit} weitere Aufgaben anzeigen
            <ChevronDown size={14} />
          </button>
        )}
      </>
    );
  };
  const openCount = counts.overdue + counts.today;

  return (
    <>
      <div className="page-intro">
        <div>
          <span className="eyebrow">
            {tab === "today"
              ? new Intl.DateTimeFormat("de-DE", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })
                  .format(new Date(snapshot.today + "T12:00:00"))
                  .toUpperCase()
              : "AUFGABENVERWALTUNG"}
          </span>
          <h1>
            {tab === "today" ? "Heute im Blick" : "Eure Aufgaben"}
            <span className="heading-dot">.</span>
          </h1>
          {tab === "tasks" && <p>Aufgaben und Wiederholungen verwalten.</p>}
        </div>
        <button className="button primary add-task" onClick={() => onCreate()}>
          <Plus size={19} />
          Neue Aufgabe
        </button>
      </div>
      {tab === "today" && (
        <div className="summary-grid">
          <button
            className={`summary-card overdue ${status === "overdue" ? "selected" : ""}`}
            onClick={() => setStatus(status === "overdue" ? "all" : "overdue")}
          >
            <div className="summary-top">
              <span className="summary-symbol">
                <TriangleAlert size={18} />
              </span>
              <span>Überfällig</span>
              <ChevronRight size={15} />
            </div>
            <div className="summary-bottom">
              <AnimatedCount value={counts.overdue} />
            </div>
          </button>
          <button
            className={`summary-card today ${status === "today" ? "selected" : ""}`}
            onClick={() => setStatus(status === "today" ? "all" : "today")}
          >
            <div className="summary-top">
              <span className="summary-symbol">
                <Sun size={19} />
              </span>
              <span>Heute</span>
              <ChevronRight size={15} />
            </div>
            <div className="summary-bottom">
              <AnimatedCount value={counts.today} />
            </div>
          </button>
          <button
            className={`summary-card week ${status === "upcoming" ? "selected" : ""}`}
            onClick={() =>
              setStatus(status === "upcoming" ? "all" : "upcoming")
            }
          >
            <div className="summary-top">
              <span className="summary-symbol">
                <CalendarDays size={18} />
              </span>
              <span>Demnächst</span>
              <ChevronRight size={15} />
            </div>
            <div className="summary-bottom">
              <AnimatedCount value={counts.week} />
            </div>
          </button>
        </div>
      )}
      <div className="content-columns">
        <div className="tasks-column">
          <div className="list-toolbar">
            <h2>
              {tab === "today" ? "Aufgaben" : "Alle Aufgaben"}
              {tab === "tasks" && <span className="count">{tasks.length}</span>}
            </h2>
            <div className="list-tools">
              {tab === "today" && (
                <button
                  ref={searchToggle}
                  className={`filter-toggle search-toggle ${searchVisible ? "selected" : ""}`}
                  aria-label={
                    searchVisible ? "Suche schließen" : "Suche öffnen"
                  }
                  aria-expanded={searchVisible}
                  aria-controls={searchId}
                  onClick={() =>
                    searchVisible ? closeSearch() : setSearchOpen(true)
                  }
                >
                  <Search size={19} />
                </button>
              )}
              <button
                className={`filter-toggle ${filters || category || member ? "selected" : ""}`}
                onClick={() => setFilters(!filters)}
                aria-expanded={filters}
              >
                <SlidersHorizontal size={16} />
                <span>Filter</span>
                {(category || member) && <i />}
              </button>
            </div>
          </div>
          {searchVisible && (
            <div className="search-field" id={searchId}>
              <Search size={18} />
              <input
                ref={searchInput}
                aria-label="Aufgaben durchsuchen"
                type="search"
                placeholder="Aufgaben durchsuchen …"
                value={query}
                onKeyDown={(event) => {
                  if (event.key === "Escape" && tab === "today") {
                    event.preventDefault();
                    closeSearch();
                  }
                }}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimits({});
                }}
              />
            </div>
          )}
          {filters && (
            <div className="filter-fields">
              <select
                aria-label="Nach Kategorie filtern"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">Alle Bereiche</option>
                {snapshot.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Nach Person filtern"
                value={member}
                onChange={(e) => setMember(e.target.value)}
              >
                <option value="">Alle Personen</option>
                <option value="shared">Gemeinsam / egal</option>
                {snapshot.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Nach Status filtern"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="all">Alle Fälligkeiten</option>
                {tab === "tasks" && (
                  <option value="active">Alle aktiven</option>
                )}
                <option value="overdue">Überfällig</option>
                <option value="today">Heute</option>
                <option value="upcoming">Demnächst</option>
                <option value="later">Später</option>
                {tab === "tasks" && (
                  <>
                    <option value="paused">Pausiert</option>
                    <option value="completed">Abgeschlossen</option>
                    <option value="archived">Archiviert</option>
                  </>
                )}
              </select>
            </div>
          )}
          {filtered && (
            <button
              className="text-button reset-filters"
              onClick={() => {
                setQuery("");
                setCategory("");
                setMember("");
                setStatus("all");
              }}
            >
              <X size={13} />
              Filter zurücksetzen
            </button>
          )}
          {snapshot.tasks.length === 0 ? (
            <div className="onboarding">
              <EmptyState
                title="Ein guter Anfang für euren Alltag."
                text="Was möchtet ihr euch nicht mehr merken müssen? Legt eure erste wiederkehrende Aufgabe an."
              >
                <button className="button primary" onClick={() => onCreate()}>
                  <Plus size={17} />
                  Erste Aufgabe anlegen
                </button>
              </EmptyState>
              <div className="starter-ideas">
                <span>EIN PAAR IDEEN FÜR DEN ANFANG</span>
                {presets.map((p) => (
                  <button key={p.title} onClick={() => onCreate(p)}>
                    <span>{p.title}</span>
                    <Plus size={17} />
                  </button>
                ))}
              </div>
            </div>
          ) : tasks.length === 0 ? (
            <EmptyState
              title={filtered ? "Nichts gefunden." : "Alles erledigt!"}
              text={
                filtered
                  ? "Versucht einen anderen Suchbegriff oder passt die Filter an."
                  : "Gerade steht nichts an. Genießt die freie Zeit."
              }
            />
          ) : tab === "tasks" ? (
            renderTasks(tasks, "all")
          ) : (
            <>
              {!filtered && openCount === 0 && (
                <div className="all-done-inline">
                  <CircleCheck size={23} />
                  <div>
                    <strong>Alles erledigt!</strong>
                  </div>
                  <Sparkles size={20} />
                </div>
              )}
              {(["overdue", "today", "upcoming", "later"] as const).map(
                (group) => {
                  const list = tasks.filter((t) => t.status === group);
                  if (!list.length) return null;
                  const labels = {
                    overdue: "Überfällig",
                    today: "Heute",
                    upcoming: "Demnächst",
                    later: "Später",
                  };
                  return (
                    <section className={`task-group ${group}`} key={group}>
                      {group === "later" ? (
                        <button
                          className="section-heading collapse-heading"
                          onClick={() => setLaterOpen(!laterOpen)}
                          aria-expanded={laterOpen}
                        >
                          <span>
                            <Clock3 size={16} />
                            {labels[group]}
                            <span className="count">{list.length}</span>
                          </span>
                          <ChevronDown
                            size={17}
                            className={laterOpen ? "rotated" : ""}
                          />
                        </button>
                      ) : (
                        <div className="section-heading">
                          <h3>
                            <span className="group-dot" />
                            {labels[group]}
                          </h3>
                          <span className="count">{list.length}</span>
                        </div>
                      )}
                      {(group !== "later" || laterOpen || filtered) &&
                        renderTasks(list, group)}
                    </section>
                  );
                },
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}
