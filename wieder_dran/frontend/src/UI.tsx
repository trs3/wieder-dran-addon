import {
  Children,
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useRef,
  type ReactElement,
  type ReactNode,
} from "react";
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
  HeartPulse,
  CircleHelp,
  Pencil,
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

export function FieldHelp({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const id = useId();
  const tip = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pinned = useRef(false);
  function hide() {
    tip.current?.hidePopover();
    pinned.current = false;
  }
  function show() {
    const popover = tip.current;
    const button = trigger.current;
    if (!popover || !button) return;
    const rect = button.getBoundingClientRect();
    const width = Math.min(300, window.innerWidth - 32);
    popover.style.width = `${width}px`;
    popover.style.left = `${Math.max(16, Math.min(rect.left, window.innerWidth - width - 16))}px`;
    popover.style.top = `${rect.bottom + 8}px`;
    popover.showPopover();
    const height = popover.getBoundingClientRect().height;
    if (rect.bottom + height + 8 > window.innerHeight - 12) {
      popover.style.top = `${Math.max(12, rect.top - height - 8)}px`;
    }
  }
  useEffect(() => {
    const dismiss = () => hide();
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && tip.current?.matches(":popover-open")) {
        event.preventDefault();
        event.stopPropagation();
        hide();
      }
    };
    window.addEventListener("keydown", escape, true);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, []);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="field-help-button"
        aria-label={`Hilfe zu ${label}`}
        aria-describedby={id}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") show();
        }}
        onPointerLeave={() => {
          if (!pinned.current) hide();
        }}
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible")) show();
        }}
        onBlur={hide}
        onClick={() => {
          if (pinned.current) hide();
          else {
            show();
            pinned.current = true;
          }
        }}
      >
        <CircleHelp size={16} aria-hidden="true" />
      </button>
      <span
        ref={tip}
        id={id}
        popover="auto"
        role="tooltip"
        className="field-help-popover"
        onToggle={() => {
          if (!tip.current?.matches(":popover-open")) pinned.current = false;
        }}
      >
        {children}
      </span>
    </>
  );
}

export function FormField({
  title,
  help,
  children,
}: {
  title: ReactNode;
  help: string;
  children: ReactNode;
}) {
  const id = useId();
  const helpLabel = typeof title === "string" ? title : "diesem Feld";
  return (
    <div className="form-field">
      <div className="field-label">
        <label htmlFor={id}>{title}</label>
        <FieldHelp label={helpLabel}>{help}</FieldHelp>
      </div>
      {Children.map(children, (child) =>
        isValidElement(child) &&
        typeof child.type === "string" &&
        ["input", "select", "textarea"].includes(child.type)
          ? cloneElement(child as ReactElement<{ id?: string }>, { id })
          : child,
      )}
    </div>
  );
}

export function Modal({
  title,
  subtitle,
  children,
  headerActions,
  bodyClassName = "",
  onClose,
  wide = false,
}: {
  title: ReactNode;
  subtitle?: string;
  children: ReactNode;
  headerActions?: ReactNode;
  bodyClassName?: string;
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
      if (dialog.isConnected && !dialog.open) {
        dialog.showModal();
        const focusTarget =
          dialog.querySelector<HTMLElement>(
            "[autofocus], [data-dialog-autofocus]",
          ) ?? dialog.querySelector<HTMLElement>("#modal-title");
        focusTarget?.focus({ preventScroll: true });
      }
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
          <h2 id="modal-title" tabIndex={-1}>
            {title}
          </h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="modal-header-actions">
          {headerActions}
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Dialog schließen"
          >
            <X size={20} />
          </button>
        </div>
      </header>
      <div className={`modal-body ${bodyClassName}`}>{children}</div>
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

export function ImportantMark() {
  return (
    <span
      className="important-marker"
      role="img"
      aria-label="Wichtig"
      title="Wichtig"
    >
      !!!
    </span>
  );
}

export function TaskCard({
  task,
  onComplete,
  onOpen,
  onEdit,
  pending,
  completing = false,
}: {
  task: Task;
  onComplete: () => void;
  onOpen: () => void;
  onEdit: () => void;
  pending: boolean;
  completing?: boolean;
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
    <div
      className={`task-completion-shell ${completing ? "is-completing" : ""}`}
    >
      <div className="task-completion-content">
        <article
          className={`task-card ${task.status} tone-${tone} ${task.priority === "high" ? "important" : ""}`}
        >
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
                {task.priority === "high" && <ImportantMark />}
              </span>
              <span className="task-meta">
                <span>{task.category_name || "Ohne Kategorie"}</span>
                <span>
                  {task.contract ? "Vertrag prüfen" : ruleLabel(task.rule)}
                </span>
                {task.contract_deadline && (
                  <span>Kündigen bis {dateLabel(task.contract_deadline)}</span>
                )}
                {task.contract?.supplier && (
                  <span>{task.contract.supplier}</span>
                )}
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
            <div className="task-actions">
              <button
                disabled={pending}
                className="complete-button task-edit-button"
                onClick={onEdit}
                aria-label={`${task.title} bearbeiten`}
                title="Aufgabe bearbeiten"
              >
                <Pencil size={21} />
              </button>
              {actionable && (
                <button
                  disabled={pending || task.completed_today}
                  className={`complete-button ${completing ? "completion-success" : ""}`}
                  onClick={onComplete}
                  aria-label={`${task.title} erledigen`}
                  title={
                    task.completed_today ? "Heute bereits erledigt" : "Erledigt"
                  }
                >
                  <Check size={21} />
                </button>
              )}
            </div>
          </div>
        </article>
      </div>
    </div>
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
      {task.contract ? "Vertrag prüfen" : ruleLabel(task.rule)}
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
