// The grants an advisor supports, read-only.
import { A, PageHead, Table, Tag } from "@/components/ui";
import { rows } from "@/lib/db";
import { day, money } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { words } from "@/lib/words";
import { advisorIds } from "../portal/_lib/access";

export default async function Advise() {
  const s = await requireSurface("advise");
  const f = s.funder, w = await words(f);
  const list = await rows(f,
    `select grant_code, project_title, recipient, stage, stage_anchor, committed_amount, currency, start_date, end_date, next_report_due, reports_overdue
     from engagement_summary where id = any($1::uuid[]) order by start_date desc nulls last`, [advisorIds(s.user)]);
  return (
    <>
      <PageHead title={`${w.engagement.many} you support`} caption={s.funderName} />
      <Table head={[w.engagement.one, "Project", w.organization.one, "Status", "Committed", "Term", `Next ${w.report.one.toLowerCase()}`]} numeric={[4]}
        empty="Nothing here yet."
        rows={list.map((g) => [<A key="a" href={`/advise/${g.grant_code}`}>{g.grant_code}</A>, g.project_title, g.recipient,
          <Tag key="t" value={g.stage_anchor} label={g.stage} />, money(g.committed_amount, g.currency),
          g.start_date ? `${day(g.start_date)} to ${day(g.end_date)}` : "", g.reports_overdue > 0 ? <Tag key="o" tone="red" label="Overdue" /> : day(g.next_report_due)])} />
    </>
  );
}
