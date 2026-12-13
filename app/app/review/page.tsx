// A reviewer's assigned reviews, outstanding first.
import { A, PageHead, Section, Table, Tag } from "@/components/ui";
import { rows } from "@/lib/db";
import { day, money } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { words } from "@/lib/words";
import { reviewerScopeParams, reviewerScopeSql } from "../portal/_lib/access";

export default async function Reviews() {
  const s = await requireSurface("review");
  const f = s.funder, w = await words(f);
  const list = await rows(f,
    `select v.id, v.requested_date, v.due_date, v.completed_date, v.outcome, label('reviews.outcome', v.outcome) as outcome_label,
            e.grant_code, e.project_title, coalesce(o.name, rc.name) as applicant, ap.name as program,
            (select sum(requested_amount) from current_budget_lines b where b.engagement_id = e.id) as requested
     from reviews v join engagements e on e.id = v.engagement_id left join organizations o on o.id = e.organization_id
     left join contacts rc on rc.id = e.recipient_contact_id left join application_programs ap on ap.id = e.application_program_id
     where v.reviewer_id = $1 and v.type = 'expert_review' and ${reviewerScopeSql().replace(/\$3/g, "$2").replace(/\$4/g, "$3").replace(/\$5/g, "$4")}
     order by v.completed_date is not null, v.due_date nulls last, v.requested_date`,
    [s.user.contactId, ...reviewerScopeParams(s.user)]);
  const todo = list.filter((r) => !r.completed_date), done = list.filter((r) => r.completed_date);
  return (
    <>
      <PageHead title="Your reviews" caption={s.funderName} />
      <Section title="To do">
        <Table head={["Application", w.organization.one, w.application_program.one, "Requested", "Due", ""]} numeric={[3]} empty="Nothing waiting. Thank you."
          rows={todo.map((r) => [r.project_title, r.applicant, r.program, money(r.requested), day(r.due_date), <A key="a" href={`/review/${r.id}`}>Review</A>])} />
      </Section>
      <Section title="Done">
        <Table head={["Application", w.organization.one, "Your recommendation", "Completed", ""]} empty="No completed reviews yet."
          rows={done.map((r) => [r.project_title, r.applicant, <Tag key="t" value={r.outcome} label={r.outcome_label} />, day(r.completed_date),
            <A key="a" href={`/review/${r.id}`}>Open</A>])} />
      </Section>
    </>
  );
}
