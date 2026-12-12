export interface Rule {
  kind: "completion" | "fixed" | "once";
  interval: number;
  unit: "day" | "week" | "month" | "year";
  anchor: string;
  relative: boolean;
}
export interface Entity {
  id: number;
  name: string;
}
export type Status =
  | "overdue"
  | "today"
  | "upcoming"
  | "later"
  | "paused"
  | "archived"
  | "completed";
export interface Contract {
  supplier: string;
  end_date: string | null;
  start_date: string | null;
  minimum_term: number | null;
  minimum_term_unit: "month" | "year";
  notice_period: number;
  notice_unit: "day" | "month";
  reminder_days: number;
}
export interface Task {
  contract: Contract | null;
  contract_deadline: string | null;
  contract_reminder_date: string | null;
  id: number;
  title: string;
  notes: string;
  category_id: number | null;
  category_name: string | null;
  member_id: number | null;
  member_name: string | null;
  priority: "low" | "normal" | "high";
  lead_days: number;
  version: number;
  rule: Rule;
  due_date: string | null;
  scheduled_date: string | null;
  last_completed: string | null;
  completion_count: number;
  completed_today: boolean;
  paused: boolean;
  archived: boolean;
  status: Status;
  days_until: number | null;
  events?: JournalEvent[];
}
export interface JournalEvent {
  id: number;
  task_id: number;
  kind: string;
  payload: {
    date?: string;
    due_date?: string;
    member_id?: number | null;
    undo?: boolean;
  };
  original_payload?: Record<string, unknown>;
  created_at: string;
  undone: boolean;
  revision_id?: number;
  revisions?: {
    id: number;
    reason: string;
    created_at: string;
    payload: { date?: string; undo?: boolean };
  }[];
  title?: string;
  version?: number;
}
export interface Snapshot {
  today: string;
  timezone: string;
  tasks: Task[];
  categories: Entity[];
  members: Entity[];
  settings: { theme?: string };
}
export interface PlanItem {
  priority: Task["priority"];
  task_id: number;
  title: string;
  date: string;
  projected: boolean;
  category_name: string | null;
  member_id: number | null;
}
