// The grant record: every derived figure from the views, everything linked to the grant, and the actions staff take.
// Actions write as the signed-in User; the database decides what is allowed and the page shows its answer.
import { notFound } from "next/navigation";
import { A, Chevron, NextStep, Notice, PageHead, Section, Submit, Summary, Table, Tag } from "@/components/ui";
import { row, rows } from "@/lib/db";
import { day, money } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { lists, words } from "@/lib/words";
import { addReview, buildSchedule, closeGrant, completeTask, generateDocument, logActivity, moveStage } from "../_lib/actions";
import { PaymentActions, ReportActions } from "../_components/row-actions";

export default async function Grant({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("staff");
  const { code } = await params;
  const sp = await searchParams;
  const f = s.funder, w = await words(f);
  const g = await row(f, `select s.*, e.stage as stage_value, e.purpose, e.close_reason as close_value from engagement_summary s join engagements e on e.id = s.id where s.grant_code = $1`, [code]);
  if (!g) notFound();
  const id = g.id, cur = g.currency, back = `/staff/grants/${code}`;

  const hasTransitions = (await row(f, "select count(*) as n from transition where list = 'engagements.stage'"))!.n > 0;
  const next = hasTransitions
    ? await rows(f, `select t.to_value as value, label('engagements.stage', t.to_value) as label, t.checks from transition t
                     where t.list = 'engagements.stage' and t.from_value = $1 order by (select sort_order from option where list = 'engagements.stage' and value = t.to_value)`, [g.stage_value])
    : await rows(f, "select value, label, '{}'::text[] as checks from option where list = 'engagements.stage' and is_active and value <> $1 order by sort_order", [g.stage_value]);

  const people = await rows(f, `select c.name, c.email, label('roles.role', r.role) as role, r.title, r.is_primary, r.end_date from roles r join contacts c on c.id = r.contact_id
                                where r.engagement_id = $1 order by r.is_primary desc, r.role`, [id]);
  const parties = await rows(f, `select o.name, label('engagement_parties.party_role', p.party_role) as role, p.amount, p.notes from engagement_parties p
                                 join organizations o on o.id = p.organization_id where p.engagement_id = $1`, [id]);
  const budget = await rows(f, "select * from budget_vs_actual where grant_code = $1 order by period_start_date nulls first, category", [code]);
  const reviews = await rows(f, "select * from review_facts where engagement_id = $1 order by requested_date nulls last, type", [id]);
  const scores = await rows(f, `select sc.review_id, label('review_scores.criterion', sc.criterion) as criterion, sc.score, sc.max_score from review_scores sc
                                join reviews v on v.id = sc.review_id where v.engagement_id = $1`, [id]);
  const agreements = await rows(f, `select a.name, label('agreements.type', a.type) as type, a.status, label('agreements.status', a.status) as status_label,
                                    a.effective_date, a.executed_date, a.expiration_date, label('agreements.amendment_type', a.amendment_type) as amendment
                                    from agreements a where a.engagement_id = $1 order by a.effective_date nulls last`, [id]);
  const payments = await rows(f, `select d.*, x.status as status_value from disbursement_facts d join disbursements x on x.id = d.id
                                  where d.engagement_id = $1 order by coalesce(d.paid_date, d.scheduled_date)`, [id]);
  const reports = await rows(f, `select t.*, r.status as status_value, r.staff_review_note from report_tracker t join reports r on r.id = t.id
                                 where t.engagement_id = $1 order by t.due_date`, [id]);
  const milestones = await rows(f, "select * from milestone_progress where grant_code = $1 order by target_date nulls last", [code]);
  const activities = await rows(f,
    `select a.id, a.name, label('activities.type', a.type) as type, a.type as type_value, a.activity_date, a.due_date, a.status, label('activities.status', a.status) as status_label,
            a.channel, a.summary, label('activities.source', a.source) as source, ac.name as assigned,
            (select string_agg(c.name || coalesce(' (' || l2.party_role || ')', ''), ', ') from activity_links l2 join contacts c on c.id = l2.contact_id where l2.activity_id = a.id) as people
     from activities a left join contacts ac on ac.id = a.assigned_to_id
     where a.id in (select l.activity_id from activity_links l where l.engagement_id = $1
                    or l.report_id in (select id from reports where engagement_id = $1)
                    or l.disbursement_id in (select id from disbursements where engagement_id = $1)
                    or l.review_id in (select id from reviews where engagement_id = $1))
     order by coalesce(a.activity_date, a.due_date) desc nulls last`, [id]);
  const documents = await rows(f,
    `select distinct d.id, d.name, label('documents.type', d.type) as type, d.status, label('documents.status', d.status) as status_label, d.link, d.document_date, d.expiration_date
     from documents d join document_links l on l.document_id = d.id
     where l.engagement_id = $1 or l.agreement_id in (select id from agreements where engagement_id = $1) or l.report_id in (select id from reports where engagement_id = $1)
     order by d.document_date desc nulls last`, [id]);
  const codes = await rows(f, `select scheme, (select name from taxonomy_scheme where key = scheme) as scheme_name, code, label, is_primary, coded_on
                               from classification_facts where engagement_id = $1 order by scheme, is_primary desc`, [id]);
  const history = await rows(f, "select stage, entered_at, days_in_stage, changed_by from stage_history where engagement_id = $1 order by entered_at desc", [id]);
  const stages = await rows(f, "select value, label from option where list = 'engagements.stage' and is_active order by sort_order");
  // Main path stages before the current one are done. An off-path stage (paused, declined, withdrawn) shows as blocked after the last main stage reached.
  type StageState = "done" | "current" | "blocked" | "todo";
  const offPath = ["paused", "declined", "withdrawn"];
  const path = stages.filter((st) => !offPath.includes(st.value));
  const visited = new Set(history.map((h) => String(h.stage)));
  const onPath = !offPath.includes(g.stage_value);
  const reached = onPath ? path.findIndex((st) => st.value === g.stage_value) : Math.max(0, ...path.map((st, i) => (visited.has(st.label) ? i : 0)));
  const chevron: { name: string; state: StageState }[] = path.map((st, i) => ({
    name: st.label,
    state: i < reached || (!onPath && i === reached) ? "done" : i === reached ? "current" : "todo",
  }));
  if (!onPath) chevron.splice(reached + 1, g.stage_value === "paused" ? 0 : chevron.length, { name: g.stage, state: "blocked" });
  const staff = await rows(f, "select id, name from contact_summary where relationship = 'Staff' order by name");
  const l = await lists(f, "reviews.outcome", "reviews.step", "engagements.close_reason");
  const outcomes = (keep: string[]) => (l["reviews.outcome"] ?? []).filter(([v]) => keep.includes(v));

  return (
    <>
      <PageHead caption={<>{code} · {g.strategic_area}{g.initiative ? ` · ${g.initiative}` : ""}{g.application_program ? ` · ${g.application_program}` : ""}</>}
        title={g.project_title}
        actions={<Tag value={g.stage_anchor} label={g.stage} />}
        where={<Chevron stages={chevron} />} />
      <Notice sp={sp} />
      <p className="govuk-body-l">{g.recipient}{g.fiscal_sponsor ? <span className="muted">{` through ${g.fiscal_sponsor}`}</span> : null}</p>

      <div className="cds-grid">
        <div className="cds-record__main">
          <Summary items={[
            ["Purpose", g.purpose],
            ["Requested", money(g.requested_amount, cur)],
            ["Approved budget", money(g.approved_budget_amount, cur)],
            ["Committed", money(g.committed_amount, cur)],
            ["Paid", money(g.paid_amount, cur)],
            ["Unpaid", g.committed_amount ? money(g.unpaid_amount, cur) : null],
            ["In-kind value", g.in_kind_estimated_value ? money(g.in_kind_estimated_value, cur) : null],
            ["Repaid", g.repaid_amount ? money(g.repaid_amount, cur) : null],
            ["Instrument", g.instrument !== "Grant" ? g.instrument : null],
            ["Grant type", g.grant_type],
            ["Source", g.source],
            ["Compliance basis", g.compliance_basis],
            ["Submitted", day(g.submitted_date)],
            ["Approved", g.approved_date ? `${day(g.approved_date)} (FY${g.approved_fiscal_year})` : null],
            ["Decision rationale", g.decision_rationale],
            ["Conditions", g.conditions],
            ["Term", g.start_date ? `${day(g.start_date)} to ${day(g.end_date)}` : null],
            ["Next report due", day(g.next_report_due)],
            ["Reports overdue", g.reports_overdue || null],
            ["Days in stage", g.days_in_stage !== null ? Math.round(g.days_in_stage) : null],
            ["Closed", g.closed_date ? `${day(g.closed_date)}${g.close_reason ? `, ${g.close_reason}` : ""}` : null],
            ["Owners", g.owners],
          ]} />
        </div>
        <aside className="cds-record__rail">
          {g.next_step && <NextStep title="Next step"><p className="govuk-body">{g.next_step}</p></NextStep>}
          <h2 className="govuk-heading-s">Move to</h2>
          {next.length ? (
            <form action={moveStage} className="inline-form" style={{ marginBottom: 20 }}>
              <input type="hidden" name="code" value={code} /><input type="hidden" name="back" value={back} />
              <select className="govuk-select" name="stage" aria-label="Next stage">
                {next.map((n) => <option key={n.value} value={n.value}>{n.label}{n.checks?.length ? ` (checks: ${n.checks.join(", ").replace(/_/g, " ")})` : ""}</option>)}
              </select>
              <Submit>Move</Submit>
            </form>
          ) : <p className="govuk-body muted">No further stages.</p>}
          {["declined", "withdrawn", "complete"].includes(g.stage_value) && (
            <form action={closeGrant} className="inline-form" style={{ marginBottom: 20 }}>
              <input type="hidden" name="code" value={code} /><input type="hidden" name="back" value={back} />
              <select className="govuk-select" name="close_reason" defaultValue={g.close_value ?? ""} aria-label="Close reason">
                <option value="">Close reason</option>
                {(l["engagements.close_reason"] ?? []).map(([v, lab]) => <option key={v} value={v}>{lab}</option>)}
              </select>
              <Submit secondary>Save</Submit>
            </form>
          )}
          <h2 className="govuk-heading-s">Do</h2>
          <div className="chips" style={{ marginBottom: 12 }}>
            <form action={buildSchedule}><input type="hidden" name="code" value={code} /><input type="hidden" name="back" value={back} /><Submit secondary>Build schedule</Submit></form>
            <form action={generateDocument}><input type="hidden" name="code" value={code} /><input type="hidden" name="back" value={back} /><input type="hidden" name="kind" value="award" /><Submit secondary>Award letter</Submit></form>
            <form action={generateDocument}><input type="hidden" name="code" value={code} /><input type="hidden" name="back" value={back} /><input type="hidden" name="kind" value="agreement" /><Submit secondary>Draft agreement</Submit></form>
            {g.stage_anchor === "declined" && <form action={generateDocument}><input type="hidden" name="code" value={code} /><input type="hidden" name="back" value={back} /><input type="hidden" name="kind" value="decline" /><Submit secondary>Decline letter</Submit></form>}
          </div>
          <details className="govuk-details">
            <summary className="govuk-details__summary"><span className="govuk-details__summary-text">Log an activity or add a task</span></summary>
            <div className="govuk-details__text">
              <form action={logActivity}>
                <input type="hidden" name="code" value={code} /><input type="hidden" name="back" value={`${back}#activity`} />
                <div className="govuk-form-group"><label className="govuk-label" htmlFor="atype">Type</label>
                  <select className="govuk-select" id="atype" name="type" defaultValue="call">
                    <option value="call">Call</option><option value="meeting">Meeting</option><option value="site_visit">Site Visit</option>
                    <option value="note">Note</option><option value="task">Task</option>
                  </select></div>
                <div className="govuk-form-group"><label className="govuk-label" htmlFor="aname">Title</label><input className="govuk-input" id="aname" name="name" required /></div>
                <div className="govuk-form-group"><label className="govuk-label" htmlFor="asum">Notes</label><textarea className="govuk-textarea" id="asum" name="summary" rows={2} /></div>
                <div className="inline-form">
                  <div className="govuk-form-group"><label className="govuk-label" htmlFor="adate">Date</label><input className="govuk-input" type="date" id="adate" name="date" /></div>
                  <div className="govuk-form-group"><label className="govuk-label" htmlFor="adue">Due (tasks)</label><input className="govuk-input" type="date" id="adue" name="due" /></div>
                  <div className="govuk-form-group"><label className="govuk-label" htmlFor="aas">Assign to</label>
                    <select className="govuk-select" id="aas" name="assigned" defaultValue={s.user.contactId ?? ""}>{staff.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
                </div>
                <Submit>Save</Submit>
              </form>
            </div>
          </details>
          <details className="govuk-details">
            <summary className="govuk-details__summary"><span className="govuk-details__summary-text">Record a review or decision</span></summary>
            <div className="govuk-details__text">
              <form action={addReview}>
                <input type="hidden" name="code" value={code} /><input type="hidden" name="back" value={`${back}#reviews`} />
                <div className="govuk-form-group"><label className="govuk-label" htmlFor="rtype">Kind</label>
                  <select className="govuk-select" id="rtype" name="type" defaultValue="diligence_check">
                    <option value="eligibility_screen">Eligibility screen</option><option value="diligence_check">Diligence check</option><option value="approval">Decision</option>
                  </select></div>
                <div className="govuk-form-group"><label className="govuk-label" htmlFor="rstep">Step</label>
                  <select className="govuk-select" id="rstep" name="step" defaultValue="">
                    <option value="">None</option>{(l["reviews.step"] ?? []).map(([v, lab]) => <option key={v} value={v}>{lab}</option>)}
                  </select></div>
                <div className="govuk-form-group"><label className="govuk-label" htmlFor="rout">Outcome</label>
                  <select className="govuk-select" id="rout" name="outcome">
                    {outcomes(["eligible", "not_eligible", "clear", "issue_found", "approved", "approved_with_conditions", "declined", "deferred"]).map(([v, lab]) => <option key={v} value={v}>{lab}</option>)}
                  </select></div>
                <div className="govuk-form-group"><label className="govuk-label" htmlFor="ramt">Amount (decisions)</label><input className="govuk-input govuk-input--width-10" id="ramt" name="amount" inputMode="decimal" /></div>
                <div className="govuk-form-group"><label className="govuk-label" htmlFor="rcond">Conditions</label><textarea className="govuk-textarea" id="rcond" name="conditions" rows={2} /></div>
                <div className="govuk-form-group"><label className="govuk-label" htmlFor="rsum">Summary</label><textarea className="govuk-textarea" id="rsum" name="summary" rows={2} /></div>
                <Submit>Record</Submit>
              </form>
            </div>
          </details>
        </aside>
      </div>

      <Section title="People" id="people">
        <Table head={["Name", "Role", "Title", "Email"]} empty="No one on this grant yet."
          rows={people.map((p) => [<span key="n">{p.name}{p.is_primary ? " (primary)" : ""}{p.end_date ? <span className="muted">{` until ${day(p.end_date)}`}</span> : null}</span>, p.role, p.title ?? "", p.email ?? ""])} />
        {parties.length > 0 && <>
          <h3 className="govuk-heading-s">Other organizations</h3>
          <Table head={[w.organization.one, "Part", "Amount", "Notes"]} numeric={[2]}
            rows={parties.map((p) => [p.name, p.role, money(p.amount, cur), p.notes ?? ""])} />
        </>}
      </Section>

      <Section title="Budget" id="budget">
        <Table head={["Category", "Period", "Requested", "Approved", "Spent", "Remaining"]} numeric={[2, 3, 4, 5]} empty="No budget lines."
          rows={budget.map((b) => [b.category, b.period_start_date ? `${day(b.period_start_date)} to ${day(b.period_end_date)}` : "", money(b.requested_amount, cur),
            money(b.approved_amount, cur), money(b.actual_amount, cur), money(b.remaining_amount, cur)])} />
      </Section>

      <Section title="Reviews and decisions" id="reviews">
        <Table head={["Review", "Kind", "Reviewer", "Outcome", "Score", "Recommended", "Completed"]} numeric={[4, 5]} empty="No reviews yet."
          rows={reviews.map((v) => {
            const sc = scores.filter((x) => x.review_id === v.id);
            return [<span key="n">{v.name}{v.step ? <span className="muted">{` · ${v.step}`}</span> : null}{v.docket ? <><br /><span className="muted">{v.docket}</span></> : null}
                      {sc.length ? <><br /><span className="muted">{sc.map((x) => `${x.criterion} ${x.score}/${x.max_score}`).join(", ")}</span></> : null}</span>,
              v.type, v.reviewer ?? "",
              v.outcome ? <Tag key="o" value={v.outcome.toLowerCase().replace(/ /g, "_")} label={v.outcome} /> : v.is_outstanding ? <Tag key="o" value="pending" label="Outstanding" /> : "",
              v.total_score !== null ? `${v.total_score}/${v.max_score}` : "", money(v.recommended_amount, cur), day(v.completed_date)];
          })} />
      </Section>

      <Section title="Agreements" id="agreements">
        <Table head={["Agreement", "Type", "Status", "Effective", "Executed", "Expires"]} empty="No agreements yet."
          rows={agreements.map((a) => [a.name, a.amendment ? `${a.type} (${a.amendment})` : a.type, <Tag key="s" value={a.status} label={a.status_label} />,
            day(a.effective_date), day(a.executed_date), day(a.expiration_date)])} />
      </Section>

      <Section title={w.disbursement.many} id="payments">
        <Table head={[w.disbursement.one, "Type", "Amount", "Scheduled", "Paid", "Status", ""]} numeric={[2]} empty="Nothing scheduled. Build the schedule once the grant is approved."
          rows={payments.map((p) => [p.name, p.type, money(p.amount, cur), day(p.scheduled_date), day(p.paid_date),
            p.waiting_on_reports ? <span key="s" className="gate">{`Waiting on ${p.waiting_on_reports}`}</span> : <Tag key="s" value={p.status_value} label={p.status} />,
            <PaymentActions key="a" id={p.id} status={p.status_value} back={`${back}#payments`} />])} />
      </Section>

      <Section title={w.report.many} id="reports">
        <Table head={[w.report.one, "Type", "Period", "Due", "Submitted", "Status", ""]} empty="No reports scheduled."
          rows={reports.map((r) => [<span key="n">{r.name}{r.releases_payment ? <><br /><span className="muted">{`Releases ${r.releases_payment}`}</span></> : null}</span>, r.type,
            r.period_start_date ? `${day(r.period_start_date)} to ${day(r.period_end_date)}` : "", day(r.due_date), day(r.submitted_date),
            r.days_overdue > 0 ? <Tag key="s" value="overdue" label={`${r.days_overdue} days overdue`} /> : <Tag key="s" value={r.status_value} label={r.status} />,
            <ReportActions key="a" id={r.id} status={r.status_value} back={`${back}#reports`} />])} />
      </Section>

      <Section title="Milestones" id="milestones">
        <Table head={["Milestone", "Type", "Target", "Latest", "Progress", "Due"]} empty="No milestones."
          rows={milestones.map((m) => [m.name, m.type,
            m.target_value !== null ? `${m.baseline_value ?? 0} to ${m.target_value} ${m.unit ?? ""}` : "",
            m.latest_value !== null ? `${m.latest_value} ${m.unit ?? ""}` : "",
            m.is_achieved ? <Tag key="p" value="accepted" label="Achieved" /> : m.progress ? <Tag key="p" value="received" label={`${m.progress}${m.percent_complete !== null ? ` ${m.percent_complete}%` : ""}`} /> : m.status,
            day(m.target_date)])} />
      </Section>

      <Section title="Activity" id="activity">
        {activities.length ? (
          <ul className="timeline">
            {activities.map((a) => (
              <li key={a.id}>
                <div className="when">
                  {day(a.activity_date ?? a.due_date)} · {a.type}{a.channel ? ` by ${a.channel}` : ""}{a.status_label ? ` · ${a.status_label}` : ""}{a.source && a.source !== "Manual" ? ` · ${a.source}` : ""}
                  {a.assigned ? ` · ${a.assigned}` : ""}
                </div>
                <strong>{a.name}</strong>
                {a.people && <div className="muted">{a.people}</div>}
                {a.summary && <div style={{ whiteSpace: "pre-line", maxHeight: 120, overflow: "hidden" }}>{a.summary}</div>}
                {a.type_value === "task" && !a.activity_date && (
                  <form action={completeTask}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="back" value={`${back}#activity`} />
                    <button className="govuk-button govuk-button--secondary" style={{ marginBottom: 0, marginTop: 6 }} type="submit">Done</button></form>
                )}
              </li>
            ))}
          </ul>
        ) : <p className="govuk-body muted">No activity yet.</p>}
      </Section>

      <Section title="Documents" id="documents">
        <Table head={["Document", "Type", "Status", "Dated", "Expires"]} empty="No documents."
          rows={documents.map((d) => [d.link ? <a key="l" className="govuk-link" href={d.link} target="_blank" rel="noreferrer">{d.name}</a> : d.name, d.type,
            <Tag key="s" value={d.status} label={d.status_label} />, day(d.document_date), day(d.expiration_date)])} />
      </Section>

      <Section title="Classification" id="codes">
        <Table head={["Code set", "Code", "Primary", "From"]} empty="Not classified."
          rows={codes.map((c) => [c.scheme_name ?? c.scheme, `${c.label} (${c.code})`, c.is_primary ? "Yes" : "", c.coded_on === "Recipient" ? `${w.organization.one} (inherited)` : w.engagement.one])} />
      </Section>

      <Section title="Stage history" id="history">
        <Table head={["Stage", "Entered", "Days", "By"]} numeric={[2]}
          rows={history.map((h) => [h.stage, day(String(h.entered_at instanceof Date ? h.entered_at.toISOString() : h.entered_at)), Math.round(h.days_in_stage), h.changed_by ?? ""])} />
      </Section>
      <p className="govuk-body"><A href="/staff/grants">{`All ${w.engagement.many.toLowerCase()}`}</A></p>
    </>
  );
}
