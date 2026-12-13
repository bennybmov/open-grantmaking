// Open application programs.
import { A, PageHead, Table } from "@/components/ui";
import { rows } from "@/lib/db";
import { day, money } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { words } from "@/lib/words";

export default async function Apply() {
  const s = await requireSurface("portal");
  const w = await words(s.funder);
  const open = await rows(s.funder,
    `select ap.id, ap.name, sa.name as area, ap.opens_date, ap.closes_date, ap.decision_date, ap.minimum_award_amount, ap.maximum_award_amount
     from application_programs ap left join strategic_areas sa on sa.id = ap.strategic_area_id where ap.status = 'open' order by ap.closes_date`);
  return (
    <>
      <PageHead title={w.application_program.many} />
      <Table head={[w.application_program.one, "Area", "Awards", "Closes", "Decisions by", ""]} empty="Nothing is open right now."
        rows={open.map((p) => [p.name, p.area, p.minimum_award_amount ? `${money(p.minimum_award_amount)} to ${money(p.maximum_award_amount)}` : "",
          day(p.closes_date), day(p.decision_date), <A key="a" href={`/portal/apply/${p.id}`}>Apply</A>])} />
    </>
  );
}
