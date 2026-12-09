// Grant Schedules: builds a grant's payment and report schedule from its own terms (approved budget, start and end,
// reporting cadence). Run by a person when a grant is approved or amended. Never duplicates what is already scheduled.
import { type Actor, type Db, asActor, one } from "../lib/db.ts";

const MONTHS: Record<string, number> = { quarterly: 3, semiannual: 6, annual: 12 };
const addMonths = (d: Date, m: number) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m, d.getUTCDate()));
const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function build(c: Db, person: Actor, grantCode: string) {
  const e = await one(c,
    `select e.id, e.grant_code, e.start_date, e.end_date, e.reporting_cadence, e.organization_id, s.approved_budget_amount, s.requested_amount, s.committed_amount,
            (select v.recommended_amount from reviews v where v.engagement_id = e.id and v.type = 'approval' and v.outcome in ('approved', 'approved_with_conditions')
             order by v.completed_date desc limit 1) as approved_amount,
            (select o.id from organizations o where o.is_own_entity order by o.created_at limit 1) as payer,
            coalesce((select value #>> '{}' from setting where key = 'default_report_type'), 'annual') as report_type
     from engagements e join engagement_summary s on s.id = e.id where e.grant_code = $1`, [grantCode]);
  if (!e) throw new Error(`No grant ${grantCode}`);
  if (!e.start_date || !e.end_date) throw new Error(`${grantCode} needs a start and end date first`);
  const total = Number(e.approved_amount ?? e.approved_budget_amount ?? e.requested_amount);
  if (!total) throw new Error(`${grantCode} has no approved amount`);
  const start = new Date(e.start_date), end = new Date(e.end_date);
  const years = Math.max(1, Math.round((end.getTime() - start.getTime()) / (365.25 * 86_400_000)));
  return asActor(c, person, async () => {
    const created = { payments: 0, reports: 0 };
    const already = Number(e.committed_amount);
    if (already < total) {
      const remaining = total - already, each = Math.round((remaining / years) * 100) / 100;
      for (let y = 0; y < years; y++) {
        const amount = y === years - 1 ? Math.round((remaining - each * (years - 1)) * 100) / 100 : each;
        const r = await c.query(
          `insert into disbursements (name, engagement_id, type, status, amount, scheduled_date, payer_id)
           select $1, $2, 'cash', 'planned', $3, $4, $5 where not exists (select 1 from disbursements where engagement_id = $2 and scheduled_date = $4)`,
          [`${grantCode} payment ${y + 1}`, e.id, amount, iso(addMonths(start, 12 * y)), e.payer]);
        created.payments += r.rowCount ?? 0;
      }
    }
    const step = MONTHS[e.reporting_cadence ?? "annual"];
    const periods: [Date, Date, string][] = [];
    if (e.reporting_cadence === "final_only") periods.push([start, end, "final"]);
    else if (step) for (let p = start; p < end; p = addMonths(p, step)) {
      const pe = new Date(Math.min(addMonths(p, step).getTime() - 86_400_000, end.getTime()));
      periods.push([p, pe, pe.getTime() >= end.getTime() ? "final" : e.report_type]);
    }
    for (const [ps, pe, type] of periods) {
      const r = await c.query(
        `insert into reports (name, engagement_id, type, status, period_start_date, period_end_date, due_date)
         values ($1, $2, $3, 'upcoming', $4, $5, $6) on conflict do nothing`,
        [`${grantCode} ${type === "final" ? "final report" : `${type.replace("_", "-")} to ${iso(pe)}`}`, e.id, type, iso(ps), iso(pe), iso(new Date(pe.getTime() + 30 * 86_400_000))]);
      created.reports += r.rowCount ?? 0;
    }
    return { grant: grantCode, total, ...created };
  });
}
