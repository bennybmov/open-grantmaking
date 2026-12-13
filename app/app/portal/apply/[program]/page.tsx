// Apply to one open application program: who is applying, the project, and its budget by category.
import { notFound, redirect } from "next/navigation";
import { A, Field, Notice, PageHead, Submit, Summary } from "@/components/ui";
import { asUser, row, rows } from "@/lib/db";
import { day, money } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { lists, words } from "@/lib/words";
import { plainError } from "../../_lib/access";

const LINES = 5;

async function apply(programId: string, form: FormData) {
  "use server";
  const s = await requireSurface("portal");
  const f = s.funder, back = `/portal/apply/${programId}`;
  const get = (k: string) => String(form.get(k) ?? "").trim();
  const title = get("title"), purpose = get("purpose"), orgId = get("organization"), orgName = get("org_name"), website = get("website");
  const lines = Array.from({ length: LINES }, (_, i) => ({ category: get(`cat_${i}`), amount: Number(get(`amt_${i}`).replace(/[$,\s]/g, "")), why: get(`why_${i}`) }))
    .filter((l) => l.category && l.amount > 0);
  const problem = !title ? "Give your project a title." : !purpose ? "Tell us what the money is for." : !orgId && !orgName ? "Tell us which organization is applying."
    : !lines.length ? "Add at least one budget line with an amount." : website && !/^https?:\/\//i.test(website) ? "Website must start with http:// or https://." : null;
  if (problem) redirect(`${back}?error=${encodeURIComponent(problem)}`);
  let code: string | null = null, err: string | null = null;
  try {
    code = await asUser(f, s.user, async (c) => {
      const p = (await c.query("select * from application_programs where id = $1 and status = 'open'", [programId])).rows[0];
      if (!p) throw new Error("This program is not open for applications.");
      // An existing organization only when the applicant already holds a role there; otherwise a person decides.
      let org: string | null = null;
      if (orgId) {
        const ok = (await c.query("select 1 from roles where contact_id = $1 and organization_id = $2", [s.user.contactId, orgId])).rowCount;
        if (!ok) throw new Error("Choose one of your organizations.");
        org = orgId;
      }
      const e = (await c.query(
        `insert into engagements (project_title, purpose, stage, organization_id, recipient_contact_id, application_program_id, grant_type, source)
         values ($1, $2, 'idea', $3, $4, $5, $6, 'application_program') returning id, grant_code`,
        [title, purpose, org, org ? null : s.user.contactId, programId, get("grant_type") || "project"])).rows[0];
      for (const l of lines)
        await c.query("insert into budget_lines (engagement_id, category, requested_amount, justification) values ($1, $2, $3, $4)", [e.id, l.category, l.amount, l.why || null]);
      await c.query(
        `insert into form_responses (name, engagement_id, purpose, form_key, form_version, status, submitted_by_id, submitted_date, answers)
         values ($1, $2, 'application', $3, 1, 'submitted', $4, current_date, $5)`,
        [`${p.application_form ?? "application"} v1`, e.id, p.application_form ?? "application", s.user.contactId,
         JSON.stringify({ project_title: title, purpose, organization: org ? { id: org } : { name: orgName, website: website || null, ein: get("ein") || null },
                          budget: lines })]);
      await c.query("insert into roles (contact_id, engagement_id, role, is_primary) values ($1, $2, 'primary_contact', true)", [s.user.contactId, e.id]);
      await c.query("insert into user_access_roles (user_id, access_role, engagement_id) values ($1, 'grantee', $2)", [s.user.id, e.id]);
      if (!org) {
        const domain = website ? new URL(website).hostname.replace(/^www\./, "") : null;
        await c.query(
          `insert into findings (name, source, kind, status, contact_id, engagement_id, fetched_date, summary, proposed_changes, external_key)
           values ($1, 'website', 'new_organization', 'pending', $2, $3, current_date, $4, $5, $6)`,
          [`New organization from an application: ${orgName}`, s.user.contactId, e.id,
           `${s.user.name} applied for ${e.grant_code} on behalf of ${orgName}${get("ein") ? ` (EIN ${get("ein")})` : ""}, which is not in the CRM. Accepting adds the organization and makes it the recipient.`,
           JSON.stringify({ _create_organization: { name: orgName, website: website || null, domains: domain ? [domain] : [] } }), `finding:application:${e.id}`]);
      }
      return e.grant_code as string;
    });
  } catch (e) { err = plainError(e); }
  if (err) redirect(`${back}?error=${encodeURIComponent(err)}`);
  redirect(`/portal/grants/${code}?done=${encodeURIComponent("Thank you. Your application is in.")}`);
}

export default async function ApplyTo({ params, searchParams }: { params: Promise<{ program: string }>; searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("portal");
  const f = s.funder, w = await words(f), { program } = await params, sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(program)) notFound();
  const p = await row(f, `select ap.*, sa.name as area from application_programs ap left join strategic_areas sa on sa.id = ap.strategic_area_id where ap.id = $1 and ap.status = 'open'`, [program]);
  if (!p) notFound();
  const mine = await rows(f, `select distinct o.id, o.name from roles r join organizations o on o.id = r.organization_id where r.contact_id = $1 and not o.is_own_entity order by o.name`, [s.user.contactId]);
  const cats = await rows(f, "select code, label from taxonomy_term where scheme = 'budget_category' order by sort_order");
  const l = await lists(f, "engagements.grant_type");
  return (
    <>
      <Notice sp={sp} />
      <PageHead title={p.name} caption={`Apply · ${p.area ?? ""}`} actions={<A href="/portal/apply">All open programs</A>} />
      <Summary items={[["Awards", p.minimum_award_amount ? `${money(p.minimum_award_amount)} to ${money(p.maximum_award_amount)}` : null],
        ["Closes", day(p.closes_date)], ["Decisions by", day(p.decision_date)]]} />
      <form action={apply.bind(null, program)} className="section">
        <h2 className="govuk-heading-m">Your organization</h2>
        {mine.length > 0 && (
          <Field label={w.organization.one}>
            <select className="govuk-select" name="organization" defaultValue={mine[0].id}>
              {mine.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              <option value="">Another organization</option>
            </select>
          </Field>
        )}
        <Field label={mine.length ? "Or, another organization's name" : "Organization name"}><input className="govuk-input" name="org_name" /></Field>
        <div className="inline-form">
          <Field label="Website"><input className="govuk-input govuk-input--width-20" name="website" placeholder="https://" /></Field>
          <Field label="EIN"><input className="govuk-input govuk-input--width-10" name="ein" placeholder="12-3456789" /></Field>
        </div>
        <h2 className="govuk-heading-m">Your project</h2>
        <Field label="Project title"><input className="govuk-input" name="title" required /></Field>
        <Field label="What is the money for?"><textarea className="govuk-textarea" name="purpose" rows={5} required /></Field>
        <Field label="Kind of support">
          <select className="govuk-select" name="grant_type" defaultValue="project">
            {(l["engagements.grant_type"] ?? []).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </Field>
        <h2 className="govuk-heading-m">Budget</h2>
        {Array.from({ length: LINES }, (_, i) => (
          <div className="inline-form" key={i} style={{ marginBottom: 12 }}>
            <Field label={i === 0 ? "Category" : ""}>
              <select className="govuk-select" name={`cat_${i}`} defaultValue="">
                <option value="">Choose</option>
                {cats.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
              </select>
            </Field>
            <Field label={i === 0 ? "Amount" : ""}><input className="govuk-input govuk-input--width-10" name={`amt_${i}`} inputMode="decimal" /></Field>
            <Field label={i === 0 ? "What it pays for" : ""}><input className="govuk-input govuk-input--width-20" name={`why_${i}`} /></Field>
          </div>
        ))}
        <Submit>Submit application</Submit>
      </form>
    </>
  );
}
