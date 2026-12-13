// One grant, as the grantee sees it: status, money once awarded, payment schedule, reports, milestones, documents, messages.
import { A, Chevron, Field, Notice, PageHead, Section, Submit, Summary, Table, Tag } from "@/components/ui";
import { rows } from "@/lib/db";
import { day, money } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { lists, words } from "@/lib/words";
import { granteeIds, scopedGrant } from "../../_lib/access";
import { sendMessage, submitReport } from "./actions";

export default async function PortalGrant({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("portal");
  const f = s.funder, w = await words(f), { code } = await params, sp = await searchParams;
  const g = await scopedGrant(f, granteeIds(s.user), code);
  const awarded = ["approved", "active", "paused", "complete"].includes(g.stage_anchor);
  const [pay, reports, milestones, docs, msgs, lines, l] = await Promise.all([
    rows(f, `select name, amount, currency, scheduled_date, paid_date, status from disbursement_facts where engagement_id = $1 and type <> 'Repayment' order by coalesce(paid_date, scheduled_date)`, [g.id]),
    rows(f, `select r.id, r.type, r.status as status_value, t.status, t.period_start_date, t.period_end_date, t.due_date, t.days_overdue, t.submitted_date, t.versions
             from reports r join report_tracker t on t.id = r.id where r.engagement_id = $1 order by r.due_date`, [g.id]),
    rows(f, `select m.id, m.name, m.type, m.target_date, m.target_value, m.unit, p.progress, p.percent_complete, p.latest_value
             from milestones m join milestone_progress p on p.id = m.id where m.engagement_id = $1 and p.status = 'Active' order by m.sort_order`, [g.id]),
    rows(f, `select distinct d.name, d.link, d.type, d.document_date from documents d join document_links dl on dl.document_id = d.id
             where dl.engagement_id = $1 and d.type in ('agreement', 'report', 'proposal', 'budget') order by d.document_date desc nulls last`, [g.id]),
    rows(f, `select a.id, a.name, a.summary, coalesce(a.activity_date, a.due_date) as at,
             (select c.name from activity_links x join contacts c on c.id = x.contact_id where x.activity_id = a.id and x.party_role = 'sender' limit 1) as sender
             from activities a join activity_links le on le.activity_id = a.id and le.engagement_id = $1
             where a.type = 'message' and a.status is distinct from 'scheduled'
               and exists (select 1 from activity_links x where x.activity_id = a.id and x.contact_id = $2)
             order by at desc, a.created_at desc`, [g.id, s.user.contactId]),
    rows(f, `select b.id, b.category, coalesce(b.approved_amount, b.requested_amount) as amount, t.label as category_label
             from current_budget_lines b left join taxonomy_term t on t.scheme = 'budget_category' and t.code = b.category where b.engagement_id = $1`, [g.id]),
    lists(f, "results.progress"),
  ]);
  // The grantee sees five plain steps keyed by the stage's anchor, so each funder's own stage names still map.
  const STEPS: [string, string][] = [["pre_award", "Submitted"], ["decision_pending", "Decision"], ["approved", "Approved"], ["active", "Active"], ["complete", "Complete"]];
  const anchor = g.stage_anchor === "paused" ? "active" : g.stage_anchor;
  const at = STEPS.findIndex(([a]) => a === anchor);
  const journey = g.stage_anchor === "declined"
    ? [{ name: "Submitted", state: "done" as const }, { name: "Decision", state: "done" as const }, { name: g.stage, state: "blocked" as const }]
    : STEPS.map(([a, name], i) => ({ name: a === "active" && g.stage_anchor === "paused" ? g.stage : name,
        state: (i < at || (a === "complete" && i === at) ? "done" : i === at ? (g.stage_anchor === "paused" ? "blocked" : "current") : "todo") as "done" | "current" | "blocked" | "todo" }));
  const open = reports.filter((r) => ["upcoming", "changes_requested"].includes(r.status_value));
  const target = open.find((r) => r.id === sp.report) ?? open[0];
  return (
    <>
      <Notice sp={sp} />
      <PageHead title={g.project_title} caption={`${g.grant_code} · ${g.recipient}`} actions={<A href="/portal">Back to your home</A>}
        where={<Chevron stages={journey} />} />
      <Summary items={[
        ["Status", <Tag key="t" value={g.stage_anchor} label={g.stage} />],
        [w.application_program.one, g.application_program],
        ["Requested", money(g.requested_amount, g.currency)],
        ["Awarded", awarded ? money(g.committed_amount, g.currency) : null],
        ["Paid so far", awarded ? money(g.paid_amount, g.currency) : null],
        ["Term", g.start_date ? `${day(g.start_date)} to ${day(g.end_date)}` : null],
        ["Conditions", awarded ? g.conditions : null],
      ]} />
      {awarded && (
        <Section title={w.disbursement.many} id="payments">
          <Table head={["Payment", "Amount", "Scheduled", "Paid", "Status"]} numeric={[1]} empty="No payments scheduled yet."
            rows={pay.map((p) => [p.name, money(p.amount, p.currency), day(p.scheduled_date), day(p.paid_date),
              <Tag key="t" value={String(p.status).toLowerCase().replace(/ /g, "_")} label={p.status} />])} />
        </Section>
      )}
      <Section title={w.report.many} id="reports">
        <Table head={[w.report.one, "Period", "Due", "Status", "Submitted"]} empty={`No ${w.report.many.toLowerCase()} scheduled yet.`}
          rows={reports.map((r) => [r.type, r.period_start_date ? `${day(r.period_start_date)} to ${day(r.period_end_date)}` : "",
            r.days_overdue > 0 ? <Tag key="o" tone="red" label={`${day(r.due_date)}, overdue`} /> : day(r.due_date),
            <Tag key="t" value={r.status_value} label={r.status} />, r.submitted_date ? `${day(r.submitted_date)}${r.versions > 1 ? ` (version ${r.versions})` : ""}` : ""])} />
        {target && (
          <form action={submitReport.bind(null, code, target.id)} className="section">
            <h3 className="govuk-heading-s">Submit your {target.type.toLowerCase()} {w.report.one.toLowerCase()}{target.period_end_date ? ` for the period ending ${day(target.period_end_date)}` : ""}</h3>
            {open.length > 1 && (
              <p className="govuk-body">Other open {w.report.many.toLowerCase()}: {open.filter((r) => r.id !== target.id).map((r) => (
                <A key={r.id} href={`/portal/grants/${code}?report=${r.id}#reports`}>{`${r.type}, due ${day(r.due_date)}`}</A>))}</p>
            )}
            <Field label="How did the period go?"><textarea className="govuk-textarea" name="summary" rows={5} required /></Field>
            <Field label="Risks or changes we should know about"><textarea className="govuk-textarea" name="risks" rows={3} /></Field>
            {milestones.length > 0 && <h4 className="govuk-heading-s">Progress</h4>}
            {milestones.map((m) => (
              <div className="inline-form" key={m.id} style={{ marginBottom: 16 }}>
                <Field label={m.name}>
                  <select className="govuk-select" name={`progress_${m.id}`} defaultValue="">
                    <option value="">Choose</option>
                    {(l["results.progress"] ?? []).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                  </select>
                </Field>
                <Field label="Percent complete"><input className="govuk-input govuk-input--width-3" name={`percent_${m.id}`} inputMode="numeric" /></Field>
              </div>
            ))}
            {lines.length > 0 && <h4 className="govuk-heading-s">Spending this period</h4>}
            {lines.map((b) => (
              <Field key={b.id} label={`${b.category_label ?? b.category} (budget ${money(b.amount, g.currency)})`}>
                <input className="govuk-input govuk-input--width-10" name={`spent_${b.id}`} inputMode="decimal" />
              </Field>
            ))}
            <Submit>Submit {w.report.one.toLowerCase()}</Submit>
          </form>
        )}
      </Section>
      {milestones.length > 0 && (
        <Section title="Milestones">
          <Table head={["Milestone", "Target", "Progress"]}
            rows={milestones.map((m) => [m.name, m.target_value ? `${m.target_value} ${m.unit ?? ""} by ${day(m.target_date)}` : day(m.target_date),
              m.progress ? `${m.progress}${m.percent_complete !== null ? `, ${m.percent_complete}%` : ""}` : "Not reported yet"])} />
        </Section>
      )}
      <Section title="Documents">
        <Table head={["Document", "Date"]} empty="No documents shared yet."
          rows={docs.map((d) => [<a key="d" className="govuk-link" href={d.link} rel="noreferrer" target="_blank">{d.name}</a>, day(d.document_date)])} />
      </Section>
      <Section title="Messages" id="messages">
        <ul className="timeline">
          {msgs.map((m) => (
            <li key={m.id}><span className="when">{day(m.at)} · {m.sender ?? s.funderName}</span><br /><strong>{m.name}</strong><br />{m.summary}</li>
          ))}
        </ul>
        <form action={sendMessage.bind(null, code)} style={{ marginTop: 16 }}>
          <Field label="Subject"><input className="govuk-input" name="subject" /></Field>
          <Field label="Message"><textarea className="govuk-textarea" name="body" rows={4} required /></Field>
          <Submit secondary>Send</Submit>
        </form>
      </Section>
    </>
  );
}
