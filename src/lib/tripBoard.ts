/** Trip board shapes and grouping. Pure, so the layout rules are testable. */
export type BoardKind = "stop" | "photo" | "packing" | "shopping" | "task";

export interface BoardItem {
  id: string;
  trip_id: string;
  kind: string;
  title: string;
  detail: string;
  day: string | null;
  at_time: string | null;
  image_url: string | null;
  done: boolean;
  created_by: string | null;
  created_at: string;
  /** EE-48: who said "I'll do it", who finished it, and the sub chat a task belongs to. */
  claimed_by?: string | null;
  completed_by?: string | null;
  completed_at?: string | null;
  subchat_id?: string | null;
}

/** Itinerary stops grouped by day (undated last), each day in time order. */
export function itineraryDays(items: BoardItem[]): { day: string | null; stops: BoardItem[] }[] {
  const stops = items.filter((i) => i.kind === "stop");
  const days = new Map<string | null, BoardItem[]>();
  for (const stop of stops) days.set(stop.day, [...(days.get(stop.day) || []), stop]);
  const order = [...days.keys()].sort((a, b) => (a === null ? 1 : b === null ? -1 : a.localeCompare(b)));
  return order.map((day) => ({
    day,
    stops: (days.get(day) || []).sort(
      (a, b) => (a.at_time || "99").localeCompare(b.at_time || "99") || a.created_at.localeCompare(b.created_at)
    ),
  }));
}

/** A checklist: open items first (oldest first), then done ones. */
export function checklist(items: BoardItem[], kind: "packing" | "shopping" | "task"): BoardItem[] {
  return items
    .filter((i) => i.kind === kind)
    .sort((a, b) => Number(a.done) - Number(b.done) || a.created_at.localeCompare(b.created_at));
}

/** "18:30:00" → "6:30 PM". */
export function clock(time: string | null): string {
  if (!time) return "";
  const [h, m] = time.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return time;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** Days a stop can be on: the trip's own dates. */
export function tripDays(start: string, end: string): string[] {
  const out: string[] = [];
  const d = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || Number.isNaN(last.getTime())) return out;
  while (d <= last && out.length < 60) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

export type ClaimState = "open" | "mine" | "theirs" | "done";

/** Where a task or supply stands for me. */
export function claimState(item: Pick<BoardItem, "done" | "claimed_by">, me: string | undefined): ClaimState {
  if (item.done) return "done";
  if (!item.claimed_by) return "open";
  return item.claimed_by === me ? "mine" : "theirs";
}

/** What I can do with it: claim an open one, drop or finish mine; the organizer can also clear or finish anyone's. */
export function claimActions(state: ClaimState, organizer: boolean): { claim: boolean; drop: boolean; finish: boolean; reopen: boolean } {
  return {
    claim: state === "open",
    drop: state === "mine" || (state === "theirs" && organizer),
    finish: state === "open" || state === "mine" || (state === "theirs" && organizer),
    reopen: state === "done",
  };
}

/** Tasks for one sub chat (or the whole trip when no sub chat is given): open first, then done. */
export function tasksFor(items: BoardItem[], subchat: string | null = null): BoardItem[] {
  return checklist(items, "task").filter((i) => subchat === null || i.subchat_id === subchat);
}
