// One review: the application, its budget, the organization, then the rubric. Other reviewers' scores stay hidden when
// the review process is blind.
import { redirect } from "next/navigation";
import { A, Field, Notice, PageHead, Section, Submit, Summary, Table, Tag } from "@/components/ui";
import { asUser, row, rows } from "@/lib/db";
import { day, money } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { lists, words } from "@/lib/words";
import { plainError, scopedReview } from "../../portal/_lib/access";

async function submitReview(id: string, form: FormData) {
  "use server";
  const s = await requireSurface("review");
  const v = await scopedReview(s.funder, s.user, id);
  const back = `/review/${id}`;
  if (v.completed_date) redirect(`${back}?error=${encodeURIComponent("This review is already complete.")}`);
  const crit = (await lists(s.funder, "review_scores.criterion"))["review_scores.criterion"] ?? [];
  const scores = crit.map(([c]) => ({ c, score: Number(form.get(`score_${c}`)), notes: String(form.get(`notes_${c}`) ?? "").trim() }));
  const outcome = String(form.get("outcome") ?? "");
  const amount = String(form.get("amount") ?? "").replace(/[$,\s]/g, "");
  const summary = String(form.get("summary") ?? "").trim();
  const problem = scores.some((x) => !(x.score >= 1 && x.score <= 5)) ? "Score every criterion from 1 to 5."
    : !["recommend", "recommend_with_changes", "do_not_recommend"].includes(outcome) ? "Choose a recommendation."
    : amount && !(Number(amount) >= 0) ? "The recommended amount must be a number." : !summary ? "Add a short summary for the decision makers." : null;
  if (problem) redirect(`${back}?error=${encodeURIComponent(problem)}`);
  let err: string | null = null;
  try {
    await asUser(s.funder, s.user, async (c) => {
      for (const x of scores)
        await c.query("insert into review_scores (review_id, criterion, score, max_score, notes) values ($1, $2, $3, 5, $4)", [id, x.c, x.score, x.notes || null]);
      await c.query("update reviews set outcome = $2, recommended_amount = $3, summary = $4, completed_date = current_date where id = $1 and completed_date is null",
        [id, outcome, amount ? Number(amount) : null, summary]);
    });
  } catch (e) { err = plainError(e); }
  redirect(err ? `${back}?error=${encodeURIComponent(err)}` : `/review?done=${encodeURIComponent("Thank you. Your review is in.")}`);
}

async function declareConflict(id: string, form: FormData) {
  "use server";
  const s = await requireSurface("review");
  const v = await scopedReview(s.funder, s.user, id);
  const why = String(form.get("why") ?? "").trim() || "Declared a conflict of interest.";
  let err: string | null = null;
  try {
    await asUser(s.funder, s.user, async (c) => {
      await c.query("update reviews set outcome = 'recused', summary = $2, completed_date = current_date where id = $1 and completed_date is null", [id, why]);
      const org = (await c.query("select organization_id from engagements where id = $1", [v.engagement_id])).rows[0]?.organization_id;
      if (org) await c.query("insert into roles (contact_id, organization_id, role, notes, start_date) values ($1, $2, 'conflict_of_interest', $3, current_date)",
        [s.user.contactId, org, why]);
    });
  } catch (e) { err = plainError(e); }
  redirect(err ? `/review/${id}?error=${encodeURIComponent(err)}` : `/review?done=${encodeURIComponent("Thank you for telling us. You are recused from this one.")}`);
}

export default async function Review({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("review");
  const f = s.funder, w = await words(f), { id } = await params, sp = await searchParams;
  const v = await scopedReview(f, s.user, id);
  const g = await row(f, `select * from engagement_summary where id = $1`, [v.engagement_id]);
  const [app, lines, org, filing, mine, crit, blind] = await Promise.all([
    row(f, `select answers, submitted_date from form_responses where engagement_id = $1 and purpose = 'application' and status = 'submitted' order by form_version desc limit 1`, [v.engagement_id]),
    rows(f, `select coalesce(t.label, b.category) as category, b.requested_amount, b.justification from current_budget_lines b
             left join taxonomy_term t on t.scheme = 'budget_category' and t.code = b.category where b.engagement_id = $1`, [v.engagement_id]),
    row(f, `select o.* , e.organization_id from engagements e left join organization_summary o on o.id = e.organization_id where e.id = $1`, [v.engagement_id]),
    row(f, `select f.* from filings f join engagements e on e.organization_id = f.organization_id where e.id = $1 order by f.tax_year desc limit 1`, [v.engagement_id]),
    rows(f, `select criterion, label('review_scores.criterion', criterion) as label, score, max_score, notes from review_scores where review_id = $1`, [id]),
    lists(f, "review_scores.criterion"),
    row(f, `select coalesce(bool_or(rp.is_blind), false) as blind from engagements e join application_programs ap on ap.id = e.application_program_id
            join review_process rp on rp.key = ap.review_process and rp.rubric_form_key is not null where e.id = $1`, [v.engagement_id]),
  ]);
  const others = blind?.blind ? [] : await rows(f,
    `select c.name, label('reviews.outcome', r.outcome) as outcome, r.recommended_amount, r.summary from reviews r left join contacts c on c.id = r.reviewer_id
     where r.engagement_id = $1 and r.type = 'expert_review' and r.id <> $2 and r.completed_date is not null`, [v.engagement_id, id]);
  const answers: Record<string, unknown> = app?.answers ?? {};
  return (
    <>
      <Notice sp={sp} />
      <PageHead title={g.project_title} caption={`${g.recipient} · ${g.application_program ?? g.strategic_area ?? ""}`} actions={<A href="/review">All your reviews</A>} />
      <div className="grid2">
        <div>
          <Section title="Application">
            <Summary items={[["Submitted", day(app?.submitted_date)], ["Requested", money(g.requested_amount, g.currency)],
              ...Object.entries(answers).filter(([k, x]) => typeof x === "string" && !["project_title"].includes(k))
                .map(([k, x]) => [k.replace(/_/g, " ").replace(/^./, (m) => m.toUpperCase()), x as string] as [string, string])]} />
            {!app && <p className="govuk-body">{g.project_title}. {g.recipient}.</p>}
          </Section>
          <Section title="Budget">
            <Table head={["Category", "Requested", "What it pays for"]} numeric={[1]}
              rows={lines.map((b) => [b.category, money(b.requested_amount, g.currency), b.justification ?? ""])} />
          </Section>
        </div>
        <Section title={w.organization.one}>
          <Summary items={[["Name", g.recipient], ["Tax status", org?.tax_status], ["NTEE", org?.ntee], ["Place", [org?.city, org?.state_or_region].filter(Boolean).join(", ")],
            ["Latest filing", filing ? `${filing.tax_year}: revenue ${money(filing.total_revenue_amount)}, expenses ${money(filing.total_expenses_amount)}, net assets ${money(filing.net_assets_amount)}` : null]]} />
        </Section>
      </div>
      {others.length > 0 && (
        <Section title="Other reviews">
          <Table head={["Reviewer", "Recommendation", "Amount", "Summary"]} numeric={[2]}
            rows={others.map((o) => [o.name, o.outcome, money(o.recommended_amount), o.summary ?? ""])} />
        </Section>
      )}
      {v.completed_date ? (
        <Section title="Your review">
          <Summary items={[["Recommendation", <Tag key="t" value={v.outcome} label={v.outcome.replace(/_/g, " ")} />], ["Amount", money(v.recommended_amount)],
            ["Summary", v.summary], ["Completed", day(v.completed_date)]]} />
          <Table head={["Criterion", "Score", "Notes"]} numeric={[1]} rows={mine.map((m) => [m.label, `${m.score} of ${m.max_score ?? 5}`, m.notes ?? ""])} />
        </Section>
      ) : (
        <>
          <form action={submitReview.bind(null, id)} className="section">
            <h2 className="govuk-heading-m">Your scores</h2>
            {(crit["review_scores.criterion"] ?? []).map(([c, label]) => (
              <div className="inline-form" key={c} style={{ marginBottom: 12 }}>
                <Field label={label}>
                  <select className="govuk-select" name={`score_${c}`} defaultValue="" required>
                    <option value="">Score</option>
                    {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </Field>
                <Field label="Notes"><input className="govuk-input govuk-input--width-30" name={`notes_${c}`} /></Field>
              </div>
            ))}
            <Field label="Recommendation">
              <select className="govuk-select" name="outcome" defaultValue="" required>
                <option value="">Choose</option>
                <option value="recommend">Recommend</option>
                <option value="recommend_with_changes">Recommend with changes</option>
                <option value="do_not_recommend">Do not recommend</option>
              </select>
            </Field>
            <Field label="Recommended amount"><input className="govuk-input govuk-input--width-10" name="amount" inputMode="decimal" /></Field>
            <Field label="Summary for the decision makers"><textarea className="govuk-textarea" name="summary" rows={4} required /></Field>
            <Submit>Submit review</Submit>
          </form>
          <form action={declareConflict.bind(null, id)} className="section">
            <h2 className="govuk-heading-m">Conflict of interest</h2>
            <Field label="What is the conflict?"><input className="govuk-input" name="why" /></Field>
            <Submit warning>Declare a conflict</Submit>
          </form>
        </>
      )}
    </>
  );
}
