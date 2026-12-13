// Decisions: grants waiting for a decision, approved grants waiting for their agreement, and upcoming docket meetings.
import { A, Notice, PageHead, Section, Table, Tag } from "@/components/ui";
import { rows } from "@/lib/db";
import { day, money } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { words } from "@/lib/words";

export default async function Decide({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("decide");
  const f = s.funder, w = await words(f), sp = await searchParams;
  const waiting = await rows(f,
    `select s.grant_code, s.project_title, s.recipient, s.strategic_area, s.application_program, s.requested_amount, s.currency, s.days_in_stage,
            (select round(avg(r.recommended_amount)) from reviews r where r.engagement_id = s.id and r.type = 'expert_review' and r.recommended_amount is not null) as avg_recommended,
            (select count(*) from reviews r where r.engagement_id = s.id and r.type = 'expert_review' and r.outcome in ('recommend', 'recommend_with_changes')) as recommends,
            (select count(*) from reviews r where r.engagement_id = s.id and r.type = 'expert_review' and r.outcome is not null and r.outcome <> 'recused') as reviews
     from engagement_summary s where s.stage_anchor = 'decision_pending' order by s.days_in_stage desc nulls last`);
  const agreeing = await rows(f,
    `select s.grant_code, s.project_title, s.recipient, s.approved_date, s.committed_amount, s.currency from engagement_summary s
     where s.stage_anchor = 'approved' and not exists (select 1 from agreements a where a.engagement_id = s.id and a.type = 'grant_agreement' and a.status = 'executed')
     order by s.approved_date`);
  const dockets = await rows(f,
    `select a.id, a.name, coalesce(a.activity_date, a.due_date) as at, a.activity_date is null as upcoming,
            (select string_agg(e.grant_code || ' ' || label('reviews.outcome', r.outcome), ', ') from activity_links l join reviews r on r.id = l.review_id
             join engagements e on e.id = r.engagement_id where l.activity_id = a.id) as decisions
     from activities a where a.type = 'docket' order by coalesce(a.activity_date, a.due_date) desc limit 10`);
  return (
    <>
      <Notice sp={sp} />
      <PageHead title="Decisions" caption={s.funderName} />
      <Section title="Waiting for a decision">
        <Table head={[w.engagement.one, "Project", w.organization.one, "Requested", "Reviewers recommend", "Average recommended", "Waiting", ""]} numeric={[3, 5]}
          empty="Nothing waiting."
          rows={waiting.map((g) => [g.grant_code, g.project_title, g.recipient, money(g.requested_amount, g.currency),
            g.reviews ? `${g.recommends} of ${g.reviews}` : "No reviews", money(g.avg_recommended, g.currency), g.days_in_stage ? `${Math.round(g.days_in_stage)} days` : "",
            <A key="a" href={`/decide/${g.grant_code}`}>Decide</A>])} />
      </Section>
      <Section title="Approved, waiting for the agreement">
        <Table head={[w.engagement.one, "Project", w.organization.one, "Approved", "Committed"]} numeric={[4]} empty="None."
          rows={agreeing.map((g) => [<A key="a" href={`/decide/${g.grant_code}`}>{g.grant_code}</A>, g.project_title, g.recipient, day(g.approved_date), money(g.committed_amount, g.currency)])} />
      </Section>
      <Section title="Dockets">
        <Table head={["Meeting", "Date", "Status", "Decisions"]} empty="No docket meetings recorded."
          rows={dockets.map((d) => [d.name, day(d.at), d.upcoming ? <Tag key="t" tone="blue" label="Upcoming" /> : <Tag key="t" tone="grey" label="Held" />, d.decisions ?? ""])} />
      </Section>
    </>
  );
}
