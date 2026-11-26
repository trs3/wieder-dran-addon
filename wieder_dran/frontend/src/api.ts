let csrf = "";
export function setCsrf(value: string) {
  csrf = value;
}
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch("/api" + path, {
      credentials: "same-origin",
      cache: "no-store",
      ...options,
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrf,
        ...options.headers,
      },
    });
  } catch {
    throw new ApiError(
      0,
      "Keine Verbindung zum Server. Bitte versuche es erneut.",
    );
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail = body.detail;
    throw new ApiError(
      response.status,
      typeof detail === "string"
        ? detail
        : Array.isArray(detail)
          ? "Bitte prüfe deine Eingaben: " +
            detail
              .map(
                (d: { loc?: string[]; msg?: string }) =>
                  `${d.loc?.slice(1).join(".")}: ${d.msg}`,
              )
              .join(" · ")
          : "Die Anfrage konnte nicht verarbeitet werden.",
    );
  }
  return response.json() as Promise<T>;
}
export const post = <T>(path: string, body: unknown) =>
  api<T>(path, { method: "POST", body: JSON.stringify(body) });
export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : "Das hat leider nicht geklappt.";
export function dateLabel(value: string | null, full = false) {
  return value
    ? new Intl.DateTimeFormat("de-DE", {
        day: "numeric",
        month: full ? "long" : "short",
        ...(full ? { year: "numeric" } : {}),
      }).format(new Date(value + "T12:00:00"))
    : "–";
}
export function plusDays(value: string, days: number) {
  const d = new Date(value + "T12:00:00");
  d.setDate(d.getDate() + days);
  return localISO(d);
}
export function localISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function ruleLabel(rule: import("./types").Rule) {
  if (rule.kind === "once") return "Einmalig";
  const units = {
    day: ["Jeden Tag", "Tage"],
    week: ["Jede Woche", "Wochen"],
    month: ["Jeden Monat", "Monate"],
    year: ["Jedes Jahr", "Jahre"],
  };
  if (rule.kind === "fixed" && rule.unit === "week") {
    const day = new Intl.DateTimeFormat("de-DE", { weekday: "long" }).format(
      new Date(rule.anchor + "T12:00:00"),
    );
    return rule.interval === 1
      ? `Jeden ${day}`
      : `Alle ${rule.interval} Wochen · ${day}`;
  }
  return rule.interval === 1
    ? units[rule.unit][0]
    : `Alle ${rule.interval} ${units[rule.unit][1]}`;
}
export const eventNames: Record<string, string> = {
  created: "Angelegt",
  complete: "Erledigt",
  skip: "Übersprungen",
  snooze: "Verschoben",
  pause: "Pausiert",
  resume: "Reaktiviert",
  archive: "Archiviert",
  unarchive: "Aus Archiv geholt",
  rule_change: "Wiederholung geändert",
};
