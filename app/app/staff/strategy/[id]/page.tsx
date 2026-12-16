// One strategic area or application program: its terms, its grants, and for an area its budgets and indicators.
import { notFound } from "next/navigation";
import { A, Notice, PageHead, Section, Submit, Summary, Table, Tag } from "@/components/ui";
import { row, rows } from "@/lib/db";
import { day, money, tone } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { lists, words } from "@/lib/words";
import { text, write } from "../../admin/_lib/act";

export default async function StrategyItem({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("staff");
  const { id } = await params, sp = await searchParams, f = s.funder, w = await words(f);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const area = await row(f,
    `select a.*, label('strategic_areas.type', a.type) as type_label, label('strategic_areas.status', a.status) as status_label, c.name as owner, pa.id as parent_id, pa.name as parent
     from strategic_areas a left join contacts c on c.id = a.owner_id left join strategic_areas pa on pa.id = a.parent_area_id where a.id = $1`, [id]);
  const program = area ? null : await row(f,
    `select p.*, label('application_programs.status', p.status) as status_label, a.id as area_id, a.name as area from application_programs p
     join strategic_areas a on a.id = p.strategic_area_id where p.id = $1`, [id]);
  if (!area && !program) notFound();

  const name = area?.name ?? program!.name;
  const grants = await rows(f,
    `select grant_code, recipient, project_title, stage, stage_anchor, requested_amount, committed_amount, paid_amount from engagement_summary
     where ${area ? "strategic_area = $1 or initiative = $1" : "application_program = $1"} order by grant_code desc`, [name]);
  const grantTable = (
    <Section title={w.engagement.many}>
      <Table head={[w.engagement.one, w.organization.one, "Project", "Stage", "Requested", "Committed", "Paid"]} numeric={[4, 5, 6]} empty={`No ${w.engagement.many.toLowerCase()}.`}
        rows={grants.map((g) => [<A key="g" href={`/staff/grants/${g.grant_code}`}>{g.grant_code}</A>, g.recipient, g.project_title,
          <Tag key="s" label={g.stage} tone={tone(g.stage_anchor)} />, money(g.requested_amount), money(g.committed_amount), money(g.paid_amount)])} />
    </Section>
  );

  if (program) {
    const st = await lists(f, "application_programs.status");
    async function saveProgram(form: FormData) {
      "use server";
      await write(`/staff/strategy/${id}`, "Saved.", (c) => c.query(
        "update application_programs set status = $2, opens_date = $3, closes_date = $4, decision_date = $5 where id = $1",
        [id, text(form, "status"), text(form, "opens"), text(form, "closes"), text(form, "decision")]));
    }
    const stages = await rows(f, `select r.stage_order, r.stage_name, r.mode, r.reviewers_per_application, r.is_blind from review_process r where r.key = $1 order by r.stage_order`, [program.review_process]);
    return (
      <>
        <PageHead title={program.name} caption={w.application_program.one} />
        <Notice sp={sp} />
        <Summary items={[[w.strategic_area.one, <A key="a" href={`/staff/strategy/${program.area_id}`}>{program.area}</A>],
          ["Status", program.status_label], ["Opens", day(program.opens_date)], ["Closes", day(program.closes_date)], ["Decision", day(program.decision_date)],
          ["Award range", `${money(program.minimum_award_amount)} to ${money(program.maximum_award_amount)}`], ["Application form", program.application_form],
          ["Application link", program.application_link ? <a className="govuk-link" href={program.application_link}>{program.application_link}</a> : null]]} />
        <form action={saveProgram} className="inline-form" style={{ margin: "16px 0" }}>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="p-status">Status</label>
            <select className="govuk-select" id="p-status" name="status" defaultValue={program.status}>{(st["application_programs.status"] ?? []).map(([v, lab]) => <option key={v} value={v}>{lab}</option>)}</select></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="p-opens">Opens</label><input className="govuk-input" type="date" id="p-opens" name="opens" defaultValue={program.opens_date ?? ""} /></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="p-closes">Closes</label><input className="govuk-input" type="date" id="p-closes" name="closes" defaultValue={program.closes_date ?? ""} /></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="p-decision">Decisions by</label><input className="govuk-input" type="date" id="p-decision" name="decision" defaultValue={program.decision_date ?? ""} /></div>
          <Submit secondary>Save</Submit>
        </form>
        <Section title="Review process">
          <Table head={["Order", "Stage", "Mode", "Reviewers each", "Blind"]} empty="No review process set."
            rows={stages.map((r) => [r.stage_order, r.stage_name, r.mode, r.reviewers_per_application ?? "", r.is_blind ? "Yes" : "No"])} />
        </Section>
        {grantTable}
      </>
    );
  }

  const [budgets, kids, indicators] = await Promise.all([
    rows(f, "select name, fiscal_year, funding_source, budget_amount, committed_amount, remaining_amount, paid_amount from budget_summary where strategic_area = $1 order by fiscal_year desc", [name]),
    rows(f, "select id, name, label('strategic_areas.type', type) as type from strategic_areas where parent_area_id = $1 order by name", [id]),
    rows(f, "select name, type, target_value, unit, latest_value, as_of_date, is_achieved from milestone_progress where strategic_area = $1 and grant_code is null", [name]),
  ]);
  return (
    <>
      <PageHead title={area!.name} caption={area!.type_label} />
      <Summary items={[["Thesis", area!.thesis], ["Owner", area!.owner], ["Status", area!.status_label],
        ["Part of", area!.parent_id ? <A key="p" href={`/staff/strategy/${area!.parent_id}`}>{area!.parent}</A> : null],
        ["Within it", kids.length ? kids.map((k, i) => <span key={k.id}>{i ? ", " : ""}<A href={`/staff/strategy/${k.id}`}>{k.name}</A></span>) : null],
        ["Runs", area!.start_date ? `${day(area!.start_date)}${area!.end_date ? ` to ${day(area!.end_date)}` : ""}` : null]]} />
      <Section title="Budgets">
        <Table head={["Budget", "Fiscal year", "Funding source", "Budget", "Committed", "Remaining", "Paid"]} numeric={[3, 4, 5, 6]} empty="No budgets."
          rows={budgets.map((b) => [b.name, b.fiscal_year, b.funding_source ?? "", money(b.budget_amount), money(b.committed_amount), money(b.remaining_amount), money(b.paid_amount)])} />
      </Section>
      {indicators.length > 0 && (
        <Section title="Indicators">
          <Table head={["Indicator", "Target", "Latest", "As of", "Achieved"]}
            rows={indicators.map((m) => [m.name, `${m.target_value ?? ""} ${m.unit ?? ""}`, m.latest_value ?? "", day(m.as_of_date), m.is_achieved ? "Yes" : "No"])} />
        </Section>
      )}
      {grantTable}
    </>
  );
}
