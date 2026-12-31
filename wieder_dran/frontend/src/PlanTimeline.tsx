import { dateLabel, plusDays } from "./api";
import type { PlanItem } from "./types";
import { ImportantMark } from "./UI";

export const TIMELINE_DAYS = 12;

export default function PlanTimeline({
  today,
  items,
  onOpen,
}: {
  today: string;
  items: PlanItem[];
  onOpen: (id: number) => void;
}) {
  const days = Array.from({ length: TIMELINE_DAYS }, (_, index) =>
    plusDays(today, index),
  );
  const rows = new Map<
    number,
    { task: PlanItem; dates: Map<string, PlanItem[]> }
  >();
  for (const item of items) {
    let row = rows.get(item.task_id);
    if (!row) {
      row = { task: item, dates: new Map() };
      rows.set(item.task_id, row);
    }
    const entries = row.dates.get(item.date) || [];
    entries.push(item);
    row.dates.set(item.date, entries);
  }
  const weekday = new Intl.DateTimeFormat("de-DE", { weekday: "short" });
  return (
    <section
      className="timeline-section"
      aria-label={`${TIMELINE_DAYS}-Tage-Planung`}
    >
      <div className="timeline-heading">
        <h2>
          {dateLabel(today)} – {dateLabel(days[TIMELINE_DAYS - 1], true)}
        </h2>
        <span>
          {rows.size} Aufgaben · {TIMELINE_DAYS} Tage
        </span>
      </div>
      <div
        className="timeline-scroll"
        tabIndex={0}
        role="region"
        aria-label="Zeitstrahl, vertikal scrollbar"
      >
        <table className="plan-timeline">
          <caption className="sr-only">
            Fälligkeiten und Prognosen für die nächsten {TIMELINE_DAYS} Tage.
            Jede Zeile zeigt eine Aufgabe.
          </caption>
          <thead>
            <tr>
              <th scope="col" className="timeline-task">
                Aufgabe
              </th>
              {days.map((day, index) => {
                const date = new Date(day + "T12:00:00");
                return (
                  <th
                    scope="col"
                    key={day}
                    className={`timeline-day ${index === 0 ? "is-today" : ""} ${[0, 6].includes(date.getDay()) ? "weekend" : ""}`}
                  >
                    <time dateTime={day} aria-label={dateLabel(day, true)}>
                      <small>
                        {index === 0 ? "Heute" : weekday.format(date)}
                      </small>
                      <strong>{date.getDate()}</strong>
                      <small>
                        {date.toLocaleDateString("de-DE", { month: "short" })}
                      </small>
                    </time>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {Array.from(rows.values()).map(({ task, dates }) => (
              <tr key={task.task_id}>
                <th scope="row" className="timeline-task">
                  <button
                    onClick={() => onOpen(task.task_id)}
                    aria-label={`${task.title} öffnen`}
                  >
                    <strong>
                      {task.title}{" "}
                      {task.priority === "high" && <ImportantMark />}
                    </strong>
                  </button>
                </th>
                {days.map((day, index) => (
                  <td
                    key={day}
                    className={`timeline-cell ${index === 0 ? "is-today" : ""} ${[0, 6].includes(new Date(day + "T12:00:00").getDay()) ? "weekend" : ""} ${dates.has(day) ? `occupied ${index <= 1 ? "near" : "soon"}` : ""} ${dates.get(day)?.some((item) => item.projected) ? "projected" : ""}`}
                  >
                    <div className="timeline-stack">
                      {dates.get(day)?.map((item, occurrence) => (
                        <button
                          key={occurrence}
                          className={`timeline-bar ${item.projected ? "projected" : "scheduled"}`}
                          onClick={() => onOpen(item.task_id)}
                          aria-label={`${item.title}, ${dateLabel(day, true)}, ${item.projected ? "Prognose" : "Fällig"}`}
                          title={`${item.title} · ${dateLabel(day, true)} · ${item.projected ? "Prognose" : "Fällig"}`}
                        >
                          {item.priority === "high" && (
                            <span aria-hidden="true">!</span>
                          )}
                        </button>
                      ))}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
