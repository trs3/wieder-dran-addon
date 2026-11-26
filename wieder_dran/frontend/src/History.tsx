import { useEffect, useState } from "react";
import {
  Check,
  ChevronRight,
  History as HistoryIcon,
  Settings2,
} from "lucide-react";
import { api, dateLabel, errorMessage, eventNames } from "./api";
import { EmptyState } from "./UI";
import type { JournalEvent, Snapshot } from "./types";

export default function History({
  snapshot,
  onOpen,
  onSettings,
}: {
  snapshot: Snapshot;
  onOpen: (id: number) => void;
  onSettings: () => void;
}) {
  const [items, setItems] = useState<JournalEvent[]>([]);
  const [limit, setLimit] = useState(50);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    api<JournalEvent[]>(`/history?limit=${limit}&kind=${filter}`)
      .then((r) => {
        if (alive) {
          setItems(r);
          setError("");
        }
      })
      .catch((e) => {
        if (alive) setError(errorMessage(e));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [snapshot, limit, filter]);
  const completions = snapshot.tasks.reduce(
    (sum, t) => sum + t.completion_count,
    0,
  );
  return (
    <>
      <div className="page-intro">
        <div>
          <span className="eyebrow">VERLAUF</span>
          <h1>Das ist erledigt.</h1>
          <p>Erledigungen und Änderungen im Überblick.</p>
        </div>
        <button className="button secondary" onClick={onSettings}>
          <Settings2 size={18} />
          Einstellungen
        </button>
      </div>
      <div className="history-summary">
        <span className="history-summary-icon">
          <Check size={27} />
        </span>
        <div>
          <strong>{completions}</strong>
          <span>Erledigungen insgesamt</span>
        </div>
      </div>
      <div className="section-heading">
        <h2>Euer Verlauf</h2>
        <select
          className="compact-select"
          aria-label="Verlauf filtern"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setLimit(50);
            setItems([]);
          }}
        >
          <option value="all">Alle Aktivitäten</option>
          <option value="complete">Nur Erledigungen</option>
        </select>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading && !items.length ? (
        <p className="loading">Verlauf wird geladen …</p>
      ) : items.length === 0 ? (
        <EmptyState
          title="Hier beginnt eure Geschichte."
          text="Sobald ihr eine Aufgabe erledigt, findet ihr sie hier wieder."
        />
      ) : (
        <div className="global-history">
          {items.map((item) => (
            <button
              key={item.id}
              className={`history-row ${item.undone ? "undone" : ""}`}
              onClick={() => onOpen(item.task_id)}
            >
              <span className={`history-icon ${item.kind}`}>
                {item.kind === "complete" ? (
                  <Check size={18} />
                ) : (
                  <HistoryIcon size={18} />
                )}
              </span>
              <span className="history-text">
                <strong>{item.title}</strong>
                <small>
                  {eventNames[item.kind] || item.kind}
                  {item.undone ? " · zurückgenommen" : ""}
                  {item.payload.member_id
                    ? ` · ${snapshot.members.find((m) => m.id === item.payload.member_id)?.name || "Person"}`
                    : ""}
                  {item.revision_id ? " · korrigiert" : ""}
                </small>
              </span>
              <span className="history-date">
                {dateLabel(item.payload.date || item.created_at.slice(0, 10))}
              </span>
              <ChevronRight size={15} />
            </button>
          ))}
        </div>
      )}
      {items.length === limit && limit < 500 && (
        <button
          className="button secondary load-more"
          onClick={() => setLimit(Math.min(500, limit + 50))}
        >
          Mehr Aktivitäten laden
        </button>
      )}
      {limit === 500 && (
        <p className="field-hint">
          Die letzten 500 Aktivitäten. Den vollständigen Verlauf findest du bei
          der jeweiligen Aufgabe und in der JSON-Sicherung.
        </p>
      )}
    </>
  );
}
