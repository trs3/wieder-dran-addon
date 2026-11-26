import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  X,
  CookingPot,
  Bath,
  BedDouble,
  Sofa,
  Sprout,
  Wrench,
  House,
  Wallet,
  Car,
  Layers,
  Check,
  CalendarDays,
  Repeat2,
  UserRound,
  ArrowUp,
  HeartPulse,
} from "lucide-react";
import { dateLabel, ruleLabel } from "./api";
import type { Task } from "./types";

export function CategoryIcon({
  name,
  size = 21,
}: {
  name: string | null;
  size?: number;
}) {
  const icons: Record<string, typeof House> = {
    Küche: CookingPot,
    Bad: Bath,
    Schlafzimmer: BedDouble,
    Wohnbereich: Sofa,
    Garten: Sprout,
    Technik: Wrench,
    "Haus und Wartung": House,
    "Finanzen und Verträge": Wallet,
    Auto: Car,
    Gesundheit: HeartPulse,
  };
  const Icon = icons[name || ""] || Layers;
  return <Icon size={size} strokeWidth={1.65} />;
}

export function Modal({
  title,
  subtitle,
  children,
  headerActions,
  onClose,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  headerActions?: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const dialog = ref.current!;
    // Let the previous dialog leave Safari's top layer before opening this one.
    // This also avoids opening/closing twice in React StrictMode's effect replay.
    const frame = window.requestAnimationFrame(() => {
      if (dialog.isConnected && !dialog.open) dialog.showModal();
    });
    const cancel = (e: Event) => {
      e.preventDefault();
      onCloseRef.current();
    };
    dialog.addEventListener("cancel", cancel);
    return () => {
      dialog.removeEventListener("cancel", cancel);
      window.cancelAnimationFrame(frame);
      if (dialog.open) dialog.close();
    };
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      className={`modal ${wide ? "wide" : ""}`}
      aria-labelledby="modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <header className="modal-header">
        <div>
          <h2 id="modal-title">{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="modal-header-actions">
          {headerActions}
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Dialog schließen"
          >
            <X size={22} />
          </button>
        </div>
      </header>
      <div className="modal-body">{children}</div>
    </dialog>,
    document.body,
  );
}

export function DueLabel({ task }: { task: Task }) {
  if (task.status === "paused")
    return <span className="due-state">Pausiert</span>;
  if (task.status === "archived")
    return <span className="due-state">Archiviert</span>;
  if (task.days_until === null)
    return <span className="due-state">Erledigt</span>;
  const days = task.days_until;
  const label =
    days < 0
      ? `${Math.abs(days)} ${days === -1 ? "Tag" : "Tage"} überfällig`
      : days === 0
        ? "Heute fällig"
        : `In ${days} ${days === 1 ? "Tag" : "Tagen"}`;
  return (
    <span
      className={`due-display ${days > 0 ? "future" : ""}`}
      aria-label={`${label}, ${dateLabel(task.due_date, true)}`}
    >
      <strong
        className={`due-number ${days === 0 ? "due-word" : ""}`}
        aria-hidden="true"
      >
        {days === 0 ? "Heute" : Math.abs(days)}
      </strong>
      <span className="due-caption" aria-hidden="true">
        {days < 0
          ? `${days === -1 ? "Tag" : "Tage"} überfällig`
          : days === 0
            ? "fällig"
            : days === 1
              ? "Tag"
              : "Tage"}
      </span>
    </span>
  );
}

export function TaskCard({
  task,
  onComplete,
  onOpen,
  pending,
}: {
  task: Task;
  onComplete: () => void;
  onOpen: () => void;
  pending: boolean;
}) {
  const actionable = !task.paused && !task.archived && !!task.due_date;
  // Color follows the effective due date, independently of lead-time filters.
  const days = task.days_until;
  const tone =
    !actionable || days === null
      ? task.status
      : days < 0
        ? "overdue"
        : days <= 1
          ? "near"
          : days <= 14
            ? "soon"
            : "distant";
  return (
    <article className={`task-card ${task.status} tone-${tone}`}>
      <div className={`due-badge ${tone}`}>
        <DueLabel task={task} />
      </div>
      <div className="task-body">
        <button
          className="task-text"
          onClick={onOpen}
          aria-label={`${task.title} öffnen`}
        >
          {task.due_date && (
            <time className="due-date" dateTime={task.due_date}>
              {new Intl.DateTimeFormat("de-DE", {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
              }).format(new Date(task.due_date + "T12:00:00"))}
            </time>
          )}
          <span className="task-title">
            {task.title}
            {task.priority === "high" && (
              <ArrowUp
                size={14}
                className="high-priority"
                aria-label="Hohe Priorität"
              />
            )}
          </span>
          <span className="task-meta">
            <span>{task.category_name || "Ohne Kategorie"}</span>
            <span>{ruleLabel(task.rule)}</span>
            {task.last_completed && (
              <span>Zuletzt am: {dateLabel(task.last_completed)}</span>
            )}
            {task.member_name && (
              <span className="task-member">
                <UserRound size={12} />
                {task.member_name}
              </span>
            )}
          </span>
        </button>
        {actionable && (
          <div className="task-actions">
            <button
              disabled={pending}
              className="complete-button"
              onClick={onComplete}
              aria-label={`${task.title} erledigen`}
              title="Erledigt"
            >
              <Check size={21} />
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

export function EmptyState({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Check size={29} strokeWidth={1.5} />
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
      {children}
    </div>
  );
}
export function RuleInfo({ task }: { task: Task }) {
  return (
    <span className="inline-info">
      <Repeat2 size={15} />
      {ruleLabel(task.rule)}
      <span>·</span>
      {task.rule.kind === "completion"
        ? "Nach Erledigung"
        : task.rule.kind === "fixed"
          ? "Fester Rhythmus"
          : "Einmalig"}
      <CalendarDays size={15} />
      {dateLabel(task.due_date)}
    </span>
  );
}
