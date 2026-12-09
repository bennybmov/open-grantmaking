// Portal home: the person's grants, what is due next, recent messages, and open application programs.
import { A, Notice, PageHead, Section, Table, Tag } from "@/components/ui";
import { rows } from "@/lib/db";
import { day, money } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { words } from "@/lib/words";
import { granteeIds } from "./_lib/access";

export default async function PortalHome({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("portal");
  const f = s.funder, w = await words(f), ids = granteeIds(s.user), sp = await searchParams;
  const grants = await rows(f,
    `select grant_code, project_title, recipient, stage, stage_anchor, committed_amount, paid_amount, currency, next_report_due
     from engagement_summary where id = any($1::uuid[]) order by grant_code`, [ids]);
  const due = await rows(f,
    `select r.grant_code, r.name, r.type, r.status, r.due_date, r.days_overdue from report_tracker r
     where r.engagement_id = any($1::uuid[]) and r.status in ('Upcoming', 'Changes Requested') order by r.due_date limit 8`, [ids]);
  const pay = await rows(f,
    `select grant_code, name, amount, currency, scheduled_date, paid_date, status from disbursement_facts
     where engagement_id = any($1::uuid[]) and stage_anchor in ('approved', 'active', 'paused', 'complete') and type <> 'Repayment'
     order by coalesce(paid_date, scheduled_date) desc limit 8`, [ids]);
  const msgs = await rows(f,
    `select distinct on (a.id) a.id, a.name, a.summary, coalesce(a.activity_date, a.due_date) as at, l.party_role,
            (select e.grant_code from activity_links x join engagements e on e.id = x.engagement_id where x.activity_id = a.id limit 1) as grant_code
     from activities a join activity_links l on l.activity_id = a.id
     where a.type = 'message' and l.contact_id = $1 and a.status is distinct from 'scheduled'
     order by a.id, at desc`, [s.user.contactId]);
  msgs.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const open = await rows(f,
    `select ap.id, ap.name, ap.closes_date, ap.minimum_award_amount, ap.maximum_award_amount from application_programs ap
     where ap.status = 'open' order by ap.closes_date`);
  return (
    <>
      <Notice sp={sp} />
      <PageHead title={`Welcome, ${s.user.name.split(" ")[0]}`} caption={s.funderName} />
      <Section title={`Your ${w.engagement.many.toLowerCase()}`}>
        <Table head={[w.engagement.one, "Project", "Status", "Committed", "Paid", `Next ${w.report.one.toLowerCase()}`]} numeric={[3, 4]}
          empty={`You have no ${w.engagement.many.toLowerCase()} yet.`}
          rows={grants.map((g) => {
            const awarded = ["approved", "active", "paused", "complete"].includes(g.stage_anchor);
            return [<A key="c" href={`/portal/grants/${g.grant_code}`}>{g.grant_code}</A>, g.project_title, <Tag key="t" value={g.stage_anchor} label={g.stage} />,
              awarded ? money(g.committed_amount, g.currency) : "", awarded ? money(g.paid_amount, g.currency) : "", day(g.next_report_due)];
          })} />
      </Section>
      <div className="grid-even">
        <Section title="Due next">
          <Table head={[w.engagement.one, w.report.one, "Due"]} empty="Nothing due. Thank you."
            rows={due.map((r) => [<A key="c" href={`/portal/grants/${r.grant_code}#reports`}>{r.grant_code}</A>, r.type,
              r.days_overdue > 0 ? <Tag key="o" tone="red" label={`${day(r.due_date)}, overdue`} /> : day(r.due_date)])} />
        </Section>
        <Section title={w.disbursement.many}>
          <Table head={[w.engagement.one, "Amount", "Date", "Status"]} numeric={[1]} empty="No payments yet."
            rows={pay.map((p) => [p.grant_code, money(p.amount, p.currency), day(p.paid_date ?? p.scheduled_date),
              <Tag key="t" value={String(p.status).toLowerCase().replace(/ /g, "_")} label={p.status} />])} />
        </Section>
      </div>
      <Section title="Messages">
        <Table head={["", "Message", w.engagement.one, "Date"]} empty="No messages yet."
          rows={msgs.slice(0, 10).map((m) => [m.party_role === "sender" ? "You wrote" : "To you", <span key="m"><strong>{m.name}</strong><br />{m.summary}</span>,
            m.grant_code ? <A key="c" href={`/portal/grants/${m.grant_code}#messages`}>{m.grant_code}</A> : "", day(m.at)])} />
      </Section>
      <Section title={w.application_program.many}>
        <Table head={[w.application_program.one, "Awards", "Closes", ""]} empty="Nothing open right now."
          rows={open.map((p) => [p.name, p.minimum_award_amount ? `${money(p.minimum_award_amount)} to ${money(p.maximum_award_amount)}` : "",
            day(p.closes_date), <A key="a" href={`/portal/apply/${p.id}`}>Apply</A>])} />
      </Section>
    </>
  );
}
