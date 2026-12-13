// Formatting shared by every surface.
export function money(n: number | null | undefined, currency = "USD") {
  if (n === null || n === undefined || Number.isNaN(n)) return "";
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
}

export function day(d: string | null | undefined) {
  if (!d) return "";
  const [y, m, dd] = d.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, dd)).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

// The design system's six meanings for any status or stage: waiting, progress, done, blocked, expiring, ended.
type Tone = "waiting" | "progress" | "done" | "blocked" | "expiring" | "ended";
const TONES: Record<string, Tone> = {
  pre_award: "progress", decision_pending: "waiting", approved: "done", active: "progress", paused: "expiring", declined: "ended", complete: "done", withdrawn: "ended",
  paid: "done", planned: "waiting", due: "expiring", pending_approval: "waiting", processing: "progress", approved_payment: "done", on_hold: "blocked",
  returned: "blocked", failed: "blocked", canceled: "ended", voided: "ended", upcoming: "waiting", received: "progress", changes_requested: "blocked", accepted: "done",
  waived: "ended", pending: "waiting", informational: "ended", dismissed: "ended", partially_accepted: "done", executed: "done", drafting: "waiting",
  sent: "progress", expired: "blocked", terminated: "ended", overdue: "blocked", issue_found: "blocked", clear: "done", eligible: "done", not_eligible: "blocked",
  recommend: "done", recommend_with_changes: "expiring", do_not_recommend: "blocked", approved_with_conditions: "done", recused: "ended", deferred: "expiring",
  open: "progress", closed: "ended", decided: "done", published: "done", draft: "waiting", submitted: "progress",
};
export function tone(value: string | null | undefined): Tone {
  return TONES[value ?? ""] ?? "waiting";
}

export function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}
