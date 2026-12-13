// The decision packet for one grant, and the decision itself. Approving records an approval Review and moves the stage in
// one step; the database checks the transition and the approver's role, and its refusal is shown as is.
import { notFound, redirect } from "next/navigation";
import { A, Field, Notice, PageHead, Section, Submit, Summary, Table, Tag } from "@/components/ui";
import { asUser, row, rows } from "@/lib/db";
import { day, money } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { words } from "@/lib/words";
import { plainError } from "../../portal/_lib/access";

async function decide(code: string, form: FormData) {
  "use server";
  const s = await requireSurface("decide");
  const outcome = String(form.get("outcome") ?? "");
  const amount = String(form.get("amount") ?? "").replace(/[$,\s]/g, "");
  const conditions = String(form.get("conditions") ?? "").trim();
  const summary = String(form.get("summary") ?? "").trim();
  const back = `/decide/${code}`;
  const problem = !["approved", "approved_with_conditions", "declined"].includes(outcome) ? "Choose a decision."
    : outcome !== "declined" && !(Number(amount) > 0) ? "Approving needs an amount."
    : outcome === "approved_with_conditions" && !conditions ? "Write the conditions." : !summary ? "Write the reason for the record." : null;
  if (problem) redirect(`${back}?error=${encodeURIComponent(problem)}`);
  let err: string | null = null;
  try {
    await asUser(s.funder, s.user, async (c) => {
      const e = (await c.query("select id, stage from engagements where grant_code = $1 for update", [code])).rows[0];
      if (!e) throw new Error("No such grant.");
      const board = (await c.query(
        `select 1 from roles r join organizations o on o.id = r.organization_id where r.contact_id = $1 and r.role = 'board_member' and o.is_own_entity`,
        [s.user.contactId])).rowCount;
      await c.query(
        `insert into reviews (name, engagement_id, reviewer_id, type, step, outcome, recommended_amount, conditions, summary, requested_date, completed_date)
         values ($1, $2, $3, 'approval', $4, $5, $6, $7, $8, current_date, current_date)`,
        [board ? "Board" : "Executive", e.id, s.user.contactId, board ? "board" : "executive", outcome, outcome === "declined" ? null : Number(amount),
         conditions || null, summary]);
      if (outcome === "declined") await c.query("update engagements set stage = 'declined', close_reason = $2 where id = $1", [e.id, String(form.get("reason") || "not_aligned")]);
      else await c.query("update engagements set stage = 'approved' where id = $1", [e.id]);
    });
  } catch (e) { err = plainError(e); }
  redirect(err ? `${back}?error=${encodeURIComponent(err)}` : `/decide?done=${encodeURIComponent(`${code} ${outcome === "declined" ? "declined" : "approved"}.`)}`);
}

export default async function Packet({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("decide");
  const f = s.funder, w = await words(f), { code } = await params, sp = await searchParams;
  const g = await row(f, "select * from engagement_summary where grant_code = $1 and stage_anchor in ('decision_pending', 'approved')", [code]);
  if (!g) notFound();
  const [lines, checks, experts, org, filings, app] = await Promise.all([
    rows(f, `select coalesce(t.label, b.category) as category, b.requested_amount, b.approved_amount, b.justification from current_budget_lines b
             left join taxonomy_term t on t.scheme = 'budget_category' and t.code = b.category where b.engagement_id = $1`, [g.id]),
    rows(f, `select type, step, outcome, completed_date, reviewer from review_facts where engagement_id = $1 and type in ('Eligibility Screen', 'Diligence Check') order by requested_date`, [g.id]),
    rows(f, `select r.id, c.name as reviewer, r.outcome, label('reviews.outcome', r.outcome) as outcome_label, r.recommended_amount, r.summary, r.completed_date,
             (select sum(score) from review_scores x where x.review_id = r.id) as total, (select sum(max_score) from review_scores x where x.review_id = r.id) as max
             from reviews r left join contacts c on c.id = r.reviewer_id where r.engagement_id = $1 and r.type = 'expert_review' order by r.requested_date`, [g.id]),
    row(f, `select o.* from organization_summary o join engagements e on e.organization_id = o.id where e.id = $1`, [g.id]),
    rows(f, `select f.tax_year, f.form_type, f.total_revenue_amount, f.total_expenses_amount, f.net_assets_amount from filings f
             join engagements e on e.organization_id = f.organization_id where e.id = $1 order by f.tax_year desc limit 3`, [g.id]),
    row(f, `select answers from form_responses where engagement_id = $1 and purpose = 'application' and status = 'submitted' order by form_version desc limit 1`, [g.id]),
  ]);
  const pending = g.stage_anchor === "decision_pending";
  return (
    <>
      <Notice sp={sp} />
      <PageHead title={g.project_title} caption={`${g.grant_code} · ${g.recipient}`} actions={<A href="/decide">All decisions</A>} />
      <div className="grid2">
        <Section title="Summary">
          <Summary items={[["Stage", <Tag key="t" value={g.stage_anchor} label={g.stage} />], ["Purpose", (app?.answers?.purpose as string) ?? null],
            [w.strategic_area.one, g.strategic_area], [w.application_program.one, g.application_program], ["Requested", money(g.requested_amount, g.currency)],
            ["Approved", g.approved_date ? `${day(g.approved_date)} for ${money(g.committed_amount, g.currency)}` : null], ["Conditions", g.conditions]]} />
        </Section>
        <Section title={w.organization.one}>
          <Summary items={[["Tax status", org?.tax_status], ["Verified", day(org?.tax_status_verified_date)], ["Sanctions screen", day(org?.sanctions_screened_date)],
            ["EIN", org?.ein], ["NTEE", org?.ntee]]} />
          <Table head={["Year", "Revenue", "Expenses", "Net assets"]} numeric={[1, 2, 3]} empty="No filings on record."
            rows={filings.map((x) => [x.tax_year, money(x.total_revenue_amount), money(x.total_expenses_amount), money(x.net_assets_amount)])} />
        </Section>
      </div>
      <Section title="Budget">
        <Table head={["Category", "Requested", "Approved", "What it pays for"]} numeric={[1, 2]}
          rows={lines.map((b) => [b.category, money(b.requested_amount, g.currency), money(b.approved_amount, g.currency), b.justification ?? ""])} />
      </Section>
      <Section title="Eligibility and diligence">
        <Table head={["Check", "Step", "Result", "By", "Completed"]} empty="No checks recorded."
          rows={checks.map((x) => [x.type, x.step ?? "", x.outcome ? <Tag key="t" value={String(x.outcome).toLowerCase().replace(/ /g, "_")} label={x.outcome} /> : <Tag key="t" tone="yellow" label="Outstanding" />,
            x.reviewer ?? "", day(x.completed_date)])} />
      </Section>
      <Section title="Expert reviews">
        <Table head={["Reviewer", "Recommendation", "Score", "Recommended", "Summary"]} numeric={[2, 3]} empty="No expert reviews."
          rows={experts.map((x) => [x.reviewer ?? "", x.outcome ? <Tag key="t" value={x.outcome} label={x.outcome_label} /> : <Tag key="t" tone="yellow" label="Outstanding" />,
            x.total ? `${x.total} of ${x.max}` : "", money(x.recommended_amount, g.currency), x.summary ?? ""])} />
      </Section>
      {pending && (
        <form action={decide.bind(null, code)} className="section">
          <h2 className="govuk-heading-m">Decision</h2>
          <Field label="Decision">
            <select className="govuk-select" name="outcome" defaultValue="" required>
              <option value="">Choose</option>
              <option value="approved">Approve</option>
              <option value="approved_with_conditions">Approve with conditions</option>
              <option value="declined">Decline</option>
            </select>
          </Field>
          <Field label="Amount"><input className="govuk-input govuk-input--width-10" name="amount" inputMode="decimal" defaultValue={g.requested_amount ?? ""} /></Field>
          <Field label="Conditions"><textarea className="govuk-textarea" name="conditions" rows={2} /></Field>
          <Field label="Reason, for the record"><textarea className="govuk-textarea" name="summary" rows={3} required /></Field>
          <Field label="If declining, why">
            <select className="govuk-select" name="reason" defaultValue="not_aligned">
              <option value="not_aligned">Not aligned</option><option value="budget">Budget</option><option value="timing">Timing</option>
              <option value="capacity">Capacity</option><option value="eligibility">Eligibility</option>
            </select>
          </Field>
          <Submit>Record decision</Submit>
        </form>
      )}
    </>
  );
}
