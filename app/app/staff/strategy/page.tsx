// Strategy: strategic areas as a tree with their grants and money, then the application programs that take applications.
import { A, PageHead, Section, Table, Tag } from "@/components/ui";
import { rows } from "@/lib/db";
import { day, money } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { words } from "@/lib/words";

export default async function Strategy() {
  const s = await requireSurface("staff");
  const f = s.funder, w = await words(f);
  const areas = await rows(f,
    `select a.id, a.name, a.parent_area_id, label('strategic_areas.type', a.type) as type, label('strategic_areas.status', a.status) as status, a.status as status_value,
            a.thesis, c.name as owner,
            (select count(*) from engagement_summary e where (e.strategic_area = a.name or e.initiative = a.name) and e.stage_anchor in ('approved', 'active', 'paused')) as active,
            (select count(*) from engagement_summary e where (e.strategic_area = a.name or e.initiative = a.name) and e.stage_anchor in ('pre_award', 'decision_pending')) as pipeline,
            (select coalesce(sum(e.committed_amount), 0) from engagement_summary e where (e.strategic_area = a.name or e.initiative = a.name) and e.stage_anchor in ('approved', 'active', 'paused', 'complete')) as committed
     from strategic_areas a left join contacts c on c.id = a.owner_id order by a.name`);
  const programs = await rows(f,
    `select p.id, p.name, a.name as area, label('application_programs.status', p.status) as status, p.status as status_value, p.opens_date, p.closes_date, p.decision_date,
            p.minimum_award_amount, p.maximum_award_amount,
            (select string_agg(x.stage || ' ' || x.n, ', ' order by x.stage) from (select stage, count(*) as n from engagement_summary e where e.application_program = p.name group by stage) x) as by_stage
     from application_programs p join strategic_areas a on a.id = p.strategic_area_id order by p.opens_date desc nulls last`);

  // Lay the areas out as a tree: each top-level area followed by its children, indented.
  const children = (pid: string | null) => areas.filter((a) => a.parent_area_id === pid);
  const ordered: { a: any; depth: number }[] = [];
  const walk = (pid: string | null, depth: number) => children(pid).forEach((a) => { ordered.push({ a, depth }); walk(a.id, depth + 1); });
  walk(null, 0);

  return (
    <>
      <PageHead title="Strategy" />
      <Section title={w.strategic_area.many}>
        <Table head={["Name", "Type", "Status", "Owner", "Active", "Pipeline", "Committed"]} numeric={[4, 5, 6]}
          rows={ordered.map(({ a, depth }) => [
            <span key="n" style={{ paddingLeft: depth * 24 }}><A href={`/staff/strategy/${a.id}`}>{a.name}</A>{a.thesis && <><br /><small className="muted">{a.thesis}</small></>}</span>,
            a.type, <Tag key="s" label={a.status} tone={a.status_value === "active" ? "green" : "grey"} />, a.owner ?? "", a.active, a.pipeline, money(a.committed)])} />
      </Section>
      <Section title={w.application_program.many}>
        <Table head={["Name", w.strategic_area.one, "Status", "Open", "Close", "Decision", "Award range", "Applications"]} empty={`No ${w.application_program.many.toLowerCase()}.`}
          rows={programs.map((p) => [<A key="n" href={`/staff/strategy/${p.id}`}>{p.name}</A>, p.area,
            <Tag key="s" label={p.status} tone={p.status_value === "open" ? "green" : p.status_value === "decided" ? "grey" : "blue"} />,
            day(p.opens_date), day(p.closes_date), day(p.decision_date),
            p.minimum_award_amount || p.maximum_award_amount ? `${money(p.minimum_award_amount)} to ${money(p.maximum_award_amount)}` : "",
            p.by_stage ? <A key="g" href={`/staff/grants?program=${encodeURIComponent(p.name)}`}>{p.by_stage}</A> : "None yet"])} />
      </Section>
    </>
  );
}
