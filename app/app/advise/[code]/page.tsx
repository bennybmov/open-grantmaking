// One grant an advisor supports: summary, reports and milestone progress, and a note to the program officer.
import { redirect } from "next/navigation";
import { A, Field, Notice, PageHead, Section, Submit, Summary, Table, Tag } from "@/components/ui";
import { asUser, row, rows } from "@/lib/db";
import { day, money } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { words } from "@/lib/words";
import { advisorIds, plainError, scopedGrant } from "../../portal/_lib/access";

async function sendNote(code: string, form: FormData) {
  "use server";
  const s = await requireSurface("advise");
  const g = await row(s.funder, "select id, project_title from engagements where grant_code = $1 and id = any($2::uuid[])", [code, advisorIds(s.user)]);
  if (!g) redirect("/advise");
  const body = String(form.get("body") ?? "").trim();
  if (!body) redirect(`/advise/${code}?error=${encodeURIComponent("Write a note first.")}`);
  let err: string | null = null;
  try {
    await asUser(s.funder, s.user, async (c) => {
      const owner = (await c.query(
        "select contact_id from roles where engagement_id = $1 and role = 'relationship_owner' and (end_date is null or end_date >= current_date) order by is_primary desc limit 1", [g.id])).rows[0];
      const a = (await c.query(
        "insert into activities (name, type, activity_date, status, channel, summary, source) values ($1, 'message', current_date, 'delivered', 'portal', $2, 'portal') returning id",
        [`Advisor note on ${g.project_title}`.slice(0, 200), body.slice(0, 5000)])).rows[0];
      await c.query("insert into activity_links (activity_id, contact_id, party_role) values ($1, $2, 'sender')", [a.id, s.user.contactId]);
      if (owner) await c.query("insert into activity_links (activity_id, contact_id, party_role) values ($1, $2, 'recipient')", [a.id, owner.contact_id]);
      await c.query("insert into activity_links (activity_id, engagement_id) values ($1, $2)", [a.id, g.id]);
    });
  } catch (e) { err = plainError(e); }
  redirect(err ? `/advise/${code}?error=${encodeURIComponent(err)}` : `/advise/${code}?done=${encodeURIComponent("Note sent to the program officer.")}`);
}

export default async function AdviseGrant({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("advise");
  const f = s.funder, w = await words(f), { code } = await params, sp = await searchParams;
  const g = await scopedGrant(f, advisorIds(s.user), code);
  const [reports, progress] = await Promise.all([
    rows(f, "select type, status, due_date, submitted_date, accepted_date, days_overdue from report_tracker where engagement_id = $1 order by due_date", [g.id]),
    rows(f, `select p.name, p.type, p.target_value, p.unit, p.target_date, p.progress, p.percent_complete, p.latest_value, p.is_achieved
             from milestone_progress p join milestones m on m.id = p.id where m.engagement_id = $1 and p.status = 'Active' order by m.sort_order`, [g.id]),
  ]);
  return (
    <>
      <Notice sp={sp} />
      <PageHead title={g.project_title} caption={`${g.grant_code} · ${g.recipient}`} actions={<A href="/advise">All</A>} />
      <Summary items={[["Status", <Tag key="t" value={g.stage_anchor} label={g.stage} />], [w.strategic_area.one, g.strategic_area],
        ["Committed", money(g.committed_amount, g.currency)], ["Paid", money(g.paid_amount, g.currency)],
        ["Term", g.start_date ? `${day(g.start_date)} to ${day(g.end_date)}` : null], ["Program officer", g.owners]]} />
      <Section title={w.report.many}>
        <Table head={[w.report.one, "Due", "Status", "Submitted", "Accepted"]} empty="None scheduled."
          rows={reports.map((r) => [r.type, r.days_overdue > 0 ? <Tag key="o" tone="red" label={`${day(r.due_date)}, overdue`} /> : day(r.due_date),
            <Tag key="t" value={String(r.status).toLowerCase().replace(/ /g, "_")} label={r.status} />, day(r.submitted_date), day(r.accepted_date)])} />
      </Section>
      <Section title="Progress">
        <Table head={["Milestone", "Target", "Latest", "Achieved"]} empty="No milestones."
          rows={progress.map((m) => [m.name, m.target_value ? `${m.target_value} ${m.unit ?? ""} by ${day(m.target_date)}` : day(m.target_date),
            m.progress ? `${m.progress}${m.latest_value !== null ? `, ${m.latest_value} ${m.unit ?? ""}` : ""}` : "Not reported",
            m.is_achieved ? <Tag key="t" tone="green" label="Yes" /> : ""])} />
      </Section>
      <form action={sendNote.bind(null, code)} className="section">
        <h2 className="govuk-heading-m">Note to the program officer</h2>
        <Field label="Note"><textarea className="govuk-textarea" name="body" rows={4} required /></Field>
        <Submit secondary>Send</Submit>
      </form>
    </>
  );
}
