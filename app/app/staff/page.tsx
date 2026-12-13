// Staff dashboard: what needs attention today, then the shape of the portfolio. Every figure comes from a derived view.
import { A, PageHead, Section, Table, Tag, Tiles } from "@/components/ui";
import { rows, row } from "@/lib/db";
import { day, money } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { words } from "@/lib/words";

export default async function Dashboard() {
  const s = await requireSurface("staff");
  const f = s.funder, w = await words(f);
  const t = await row(f, `select
      (select count(*) from engagement_summary where stage_anchor in ('pre_award', 'decision_pending')) as pipeline,
      (select count(*) from engagement_summary where stage_anchor in ('approved', 'active', 'paused')) as active,
      (select coalesce(sum(committed_amount), 0) from engagement_summary where stage_anchor in ('approved', 'active', 'paused')) as committed,
      (select count(*) from report_tracker where days_overdue > 0) as overdue_reports,
      (select count(*) from disbursements where status in ('planned', 'due', 'pending_approval', 'approved') and scheduled_date <= current_date + 30) as payments_due,
      (select count(*) from findings where status = 'pending') as findings,
      (select count(*) from engagement_summary where stage_anchor = 'decision_pending') as decisions`);
  const tasks = await rows(f,
    `select a.name, a.due_date, (select e.grant_code from activity_links l join engagements e on e.id = l.engagement_id where l.activity_id = a.id limit 1) as grant_code
     from activities a where a.type = 'task' and a.activity_date is null and a.assigned_to_id = $1 order by a.due_date nulls last limit 8`, [s.user.contactId]);
  const due = await rows(f,
    `select grant_code, recipient, name, status, amount, scheduled_date, waiting_on_reports from disbursement_facts
     where status in ('Planned', 'Due', 'Pending Approval', 'Approved') and scheduled_date <= current_date + 30 order by scheduled_date limit 8`);
  const overdue = await rows(f, `select grant_code, recipient, type, due_date, days_overdue from report_tracker where days_overdue > 0 order by days_overdue desc limit 8`);
  const byArea = await rows(f,
    `select coalesce(strategic_area, 'None') as area, count(*) filter (where stage_anchor in ('approved', 'active', 'paused')) as active,
            count(*) filter (where stage_anchor in ('pre_award', 'decision_pending')) as pipeline,
            coalesce(sum(committed_amount) filter (where stage_anchor in ('approved', 'active', 'paused', 'complete')), 0) as committed
     from engagement_summary group by 1 order by committed desc`);
  return (
    <>
      <PageHead title={`Good day, ${s.user.name.split(" ")[0]}`} caption={s.funderName} />
      <Tiles items={[
        { label: `${w.engagement.many} in the pipeline`, value: t.pipeline, href: "/staff/grants" },
        { label: `Active ${w.engagement.many.toLowerCase()}`, value: t.active, href: "/staff/grants?view=list&anchor=active" },
        { label: "Committed to active", value: money(t.committed), tone: "ok" },
        { label: "Waiting for a decision", value: t.decisions, href: "/staff/grants?anchor=decision_pending", tone: t.decisions ? "watch" : undefined },
        { label: `${w.disbursement.many} due in 30 days`, value: t.payments_due, href: "/staff/payments", tone: t.payments_due ? "watch" : undefined },
        { label: `Overdue ${w.report.many.toLowerCase()}`, value: t.overdue_reports, href: "/staff/reports", tone: t.overdue_reports ? "alert" : undefined },
        { label: `${w.finding.many} to review`, value: t.findings, href: "/staff/findings", tone: t.findings ? "watch" : undefined },
      ]} />
      <div className="grid-even">
        <Section title="My tasks">
          <Table head={["Task", "Due", w.engagement.one]} empty="No open tasks."
            rows={tasks.map((x) => [x.name, day(x.due_date), x.grant_code ? <A href={`/staff/grants/${x.grant_code}`}>{x.grant_code}</A> : ""])} />
        </Section>
        <Section title={`${w.disbursement.many} coming up`} actions={<A href="/staff/payments">All</A>}>
          <Table head={[w.engagement.one, "Amount", "Scheduled", "Status"]} numeric={[1]}
            rows={due.map((x) => [<A key="g" href={`/staff/grants/${x.grant_code}`}>{x.grant_code}</A>, money(x.amount), day(x.scheduled_date),
              x.waiting_on_reports ? <span className="gate">Waiting on report</span> : <Tag value={x.status.toLowerCase().replace(/ /g, "_")} label={x.status} />])} />
        </Section>
      </div>
      <Section title={`Overdue ${w.report.many.toLowerCase()}`} actions={<A href="/staff/reports">All</A>}>
        <Table head={[w.engagement.one, w.organization.one, "Type", "Due", "Days overdue"]} numeric={[4]} empty="Nothing overdue."
          rows={overdue.map((x) => [<A key="g" href={`/staff/grants/${x.grant_code}`}>{x.grant_code}</A>, x.recipient, x.type, day(x.due_date), x.days_overdue])} />
      </Section>
      <Section title="By strategic area">
        <Table head={["Strategic area", "Active", "In pipeline", "Committed"]} numeric={[1, 2, 3]}
          rows={byArea.map((x) => [x.area, x.active, x.pipeline, money(x.committed)])} />
      </Section>
    </>
  );
}
