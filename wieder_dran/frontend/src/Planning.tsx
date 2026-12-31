import { useEffect, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Sparkles,
} from "lucide-react";
import { api, dateLabel, errorMessage, localISO, plusDays } from "./api";
import { EmptyState, ImportantMark } from "./UI";
import PlanTimeline, { TIMELINE_DAYS } from "./PlanTimeline";
import type { PlanItem, Snapshot } from "./types";

export default function Planning({
  snapshot,
  onOpen,
}: {
  snapshot: Snapshot;
  onOpen: (id: number) => void;
}) {
  const [mode, setMode] = useState("timeline");
  const [month, setMonth] = useState(snapshot.today.slice(0, 7) + "-01");
  const [plan, setPlan] = useState<{
    range: string;
    items: PlanItem[];
    error?: string;
  } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const start = mode === "calendar" ? month : snapshot.today;
  const monthDate = new Date(month + "T12:00:00");
  const lastMonthDay = localISO(
    new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0, 12),
  );
  const end =
    mode === "calendar"
      ? lastMonthDay
      : plusDays(start, mode === "timeline" ? TIMELINE_DAYS - 1 : 29);
  const range = `/plan?start=${start}&end=${end}`;
  // Keep the scroll container mounted while refreshing the current range.
  const current = plan?.range === range ? plan : null;
  const items = current?.items ?? [];
  const error = current?.error;
  useEffect(() => {
    let alive = true;
    api<PlanItem[]>(range)
      .then((items) => {
        if (alive) setPlan({ range, items });
      })
      .catch((e) => {
        if (alive)
          setPlan((previous) => ({
            range,
            items: previous?.range === range ? previous.items : [],
            error: errorMessage(e),
          }));
      });
    return () => {
      alive = false;
    };
  }, [range, snapshot]);
  const groups = items
    .filter((i) => !selected || i.date === selected)
    .reduce<Record<string, PlanItem[]>>((a, i) => {
      (a[i.date] ||= []).push(i);
      return a;
    }, {});
  const monthLength = new Date(
    monthDate.getFullYear(),
    monthDate.getMonth() + 1,
    0,
  ).getDate();
  const offset = (monthDate.getDay() + 6) % 7;
  function move(n: number) {
    setMonth(
      localISO(
        new Date(monthDate.getFullYear(), monthDate.getMonth() + n, 1, 12),
      ),
    );
    setSelected(null);
  }
  return (
    <>
      <div className="page-intro">
        <div>
          <span className="eyebrow">PLANUNG</span>
          <h1>Gut geplant.</h1>
          <p>Was als Nächstes ansteht – und was noch Zeit hat.</p>
        </div>
        <CalendarDays className="intro-icon" size={40} strokeWidth={1} />
      </div>
      <div className="segmented planning-tabs">
        {[
          ["timeline", `Zeitstrahl · ${TIMELINE_DAYS} Tage`],
          ["30", "Liste"],
          ["calendar", "Kalender"],
        ].map(([value, label]) => (
          <button
            className={mode === value ? "active" : ""}
            aria-pressed={mode === value}
            key={value}
            onClick={() => {
              setMode(value);
              setSelected(null);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="planning-note">
        <Sparkles size={15} />
        {mode === "timeline"
          ? "Schraffierte Zellen"
          : "Gestrichelte Termine"}{" "}
        sind Prognosen. Der tatsächliche Termin richtet sich nach eurer
        Erledigung.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {mode === "calendar" && (
        <section className="calendar">
          <div className="calendar-header">
            <button
              className="icon-button"
              aria-label="Vorheriger Monat"
              onClick={() => move(-1)}
            >
              <ChevronLeft />
            </button>
            <h2>
              {new Intl.DateTimeFormat("de-DE", {
                month: "long",
                year: "numeric",
              }).format(monthDate)}
            </h2>
            <button
              className="icon-button"
              aria-label="Nächster Monat"
              onClick={() => move(1)}
            >
              <ChevronRight />
            </button>
          </div>
          <div className="calendar-grid">
            {["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((d) => (
              <span className="weekday" key={d}>
                {d}
              </span>
            ))}
            {Array.from({ length: offset }, (_, i) => (
              <span key={"empty" + i} />
            ))}
            {Array.from({ length: monthLength }, (_, i) => {
              const day = month.slice(0, 8) + String(i + 1).padStart(2, "0");
              const dayItems = items.filter((p) => p.date === day);
              return (
                <button
                  aria-label={`${dateLabel(day, true)}, ${dayItems.length} Termine`}
                  aria-pressed={selected === day}
                  key={day}
                  className={`${day === snapshot.today ? "is-today" : ""} ${day === selected ? "selected" : ""}`}
                  onClick={() => setSelected(day === selected ? null : day)}
                >
                  <span>{i + 1}</span>
                  {dayItems.length > 0 && (
                    <span className="calendar-dots">
                      {dayItems.slice(0, 3).map((p, j) => (
                        <i key={j} className={p.projected ? "projected" : ""} />
                      ))}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {selected && (
            <button className="text-button" onClick={() => setSelected(null)}>
              Alle Tage anzeigen
            </button>
          )}
        </section>
      )}
      {!current ? (
        <p className="loading" role="status">
          Planung wird geladen …
        </p>
      ) : error && !items.length ? null : Object.keys(groups).length === 0 ? (
        <EmptyState
          title="Hier ist noch Platz."
          text="In diesem Zeitraum stehen keine Aufgaben an."
        />
      ) : mode === "timeline" ? (
        <PlanTimeline today={snapshot.today} items={items} onOpen={onOpen} />
      ) : (
        <div className="plan-list">
          {Object.entries(groups).map(([day, entries]) => (
            <section key={day}>
              <div className="section-heading">
                <h2>
                  {day === snapshot.today ? "Heute" : dateLabel(day, true)}
                </h2>
                <span className="count">{entries.length}</span>
              </div>
              {entries.slice(0, 100).map((item, index) => (
                <button
                  className={`plan-item ${item.projected ? "projected" : ""}`}
                  key={`${item.task_id}-${index}`}
                  onClick={() => onOpen(item.task_id)}
                >
                  <span className="plan-item-icon">
                    <CalendarDays size={18} />
                  </span>
                  <span>
                    <strong>
                      {item.title}{" "}
                      {item.priority === "high" && <ImportantMark />}
                    </strong>
                    <small>{item.category_name || "Ohne Kategorie"}</small>
                  </span>
                  <span className="plan-label">
                    {item.projected ? "Prognose" : "Fällig"}
                  </span>
                  <ChevronRight size={16} />
                </button>
              ))}
              {entries.length > 100 && (
                <p className="field-hint">
                  {entries.length - 100} weitere Termine. Nutze die
                  Aufgabenverwaltung für den vollständigen Bestand.
                </p>
              )}
            </section>
          ))}
        </div>
      )}
    </>
  );
}
