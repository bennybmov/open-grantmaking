// People: everyone the funder knows, with what they are doing with the funder and where they work.
import { A, PageHead, Table, Tag } from "@/components/ui";
import { rows } from "@/lib/db";
import { day } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { words } from "@/lib/words";

const TONE: Record<string, string> = { Staff: "blue", Board: "purple", Grantee: "green", Applicant: "turquoise", Advisor: "yellow", Referrer: "orange", Other: "grey" };

export default async function People({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("staff");
  const sp = await searchParams, f = s.funder, w = await words(f);
  const q = sp.q?.trim() ?? "";
  const people = await rows(f,
    `select id, name, email, title, employer, relationship, last_activity_date from contact_summary
     where ($1 = '' or name ilike '%' || $1 || '%' or email ilike '%' || $1 || '%' or employer ilike '%' || $1 || '%')
       and ($2 = '' or relationship = $2) order by name`, [q, sp.rel ?? ""]);
  return (
    <>
      <PageHead title={w.contact.many} actions={<A href="/staff/people/new">{`Add ${w.contact.one.toLowerCase()}`}</A>} />
      <form className="filters" method="get">
        <div className="govuk-form-group"><label className="govuk-label" htmlFor="q">Name, email or employer</label>
          <input className="govuk-input govuk-input--width-20" id="q" name="q" defaultValue={q} /></div>
        <div className="govuk-form-group"><label className="govuk-label" htmlFor="rel">Relationship</label>
          <select className="govuk-select" id="rel" name="rel" defaultValue={sp.rel ?? ""}><option value="">All</option>
            {Object.keys(TONE).map((r) => <option key={r}>{r}</option>)}</select></div>
        <button className="govuk-button govuk-button--secondary" type="submit">Filter</button>
      </form>
      <p className="govuk-body muted">{people.length} {people.length === 1 ? w.contact.one.toLowerCase() : w.contact.many.toLowerCase()}</p>
      <Table head={["Name", "Title", w.organization.one, "Relationship", "Email", "Last activity"]}
        rows={people.map((p) => [<A key="n" href={`/staff/people/${p.id}`}>{p.name}</A>, p.title ?? "", p.employer ?? "",
          <Tag key="r" label={p.relationship} tone={TONE[p.relationship]} />, p.email ?? "", day(p.last_activity_date)])} />
    </>
  );
}
