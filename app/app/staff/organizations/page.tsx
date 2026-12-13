// Organizations: search and filter, with derived tax status and the relationship to the funder.
import { A, Notice, PageHead, Table, Tag } from "@/components/ui";
import { rows } from "@/lib/db";
import { money } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { lists, words } from "@/lib/words";

const RELATIONSHIP_TONE: Record<string, string> = { "Current Grantee": "green", "Past Grantee": "grey", Applicant: "blue", Declined: "grey", None: "grey" };
const TAX_TONE: Record<string, string> = { Revoked: "red", Unknown: "yellow", "For-Profit": "grey" };

export default async function Organizations({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("staff");
  const sp = await searchParams, f = s.funder, w = await words(f);
  const l = await lists(f, "organizations.type");
  const q = sp.q?.trim() ?? "";
  const orgs = await rows(f,
    `select o.id, o.name, o.type, o.tax_status, o.ein, o.city, o.state_or_region, o.country, o.relationship, o.committed_amount, o.latest_filing_year
     from organization_summary o
     where not o.is_own_entity
       and ($1 = '' or o.name ilike '%' || $1 || '%' or o.ein = $1)
       and ($2 = '' or o.type = (select label from option where list = 'organizations.type' and value = $2))
       and ($3 = '' or o.tax_status = $3) and ($4 = '' or o.relationship = $4)
     order by o.name`, [q, sp.type ?? "", sp.tax ?? "", sp.rel ?? ""]);
  const taxes = await rows<{ tax_status: string }>(f, "select distinct tax_status from organization_summary where not is_own_entity order by 1");
  return (
    <>
      <PageHead title={w.organization.many} actions={<A href="/staff/organizations/new">Add {w.organization.one.toLowerCase()}</A>} />
      <Notice sp={sp} />
      <form className="filters" method="get">
        <div className="govuk-form-group"><label className="govuk-label" htmlFor="q">Name or EIN</label>
          <input className="govuk-input govuk-input--width-20" id="q" name="q" defaultValue={q} /></div>
        <div className="govuk-form-group"><label className="govuk-label" htmlFor="type">Type</label>
          <select className="govuk-select" id="type" name="type" defaultValue={sp.type ?? ""}><option value="">All</option>
            {(l["organizations.type"] ?? []).map(([v, lab]) => <option key={v} value={v}>{lab}</option>)}</select></div>
        <div className="govuk-form-group"><label className="govuk-label" htmlFor="tax">Tax status</label>
          <select className="govuk-select" id="tax" name="tax" defaultValue={sp.tax ?? ""}><option value="">All</option>
            {taxes.map((t) => <option key={t.tax_status}>{t.tax_status}</option>)}</select></div>
        <div className="govuk-form-group"><label className="govuk-label" htmlFor="rel">Relationship</label>
          <select className="govuk-select" id="rel" name="rel" defaultValue={sp.rel ?? ""}><option value="">All</option>
            {Object.keys(RELATIONSHIP_TONE).map((r) => <option key={r}>{r}</option>)}</select></div>
        <button className="govuk-button govuk-button--secondary" type="submit">Filter</button>
      </form>
      <p className="govuk-body muted">{orgs.length} {orgs.length === 1 ? w.organization.one.toLowerCase() : w.organization.many.toLowerCase()}</p>
      <Table head={["Name", "Type", "Tax status", "EIN", "Place", "Relationship", "Committed", "Latest 990"]} numeric={[6]}
        rows={orgs.map((o) => [
          <A key="n" href={`/staff/organizations/${o.id}`}>{o.name}</A>, o.type, <Tag key="t" label={o.tax_status} tone={TAX_TONE[o.tax_status] ?? "green"} />,
          o.ein ?? "", [o.city, o.state_or_region, o.country !== "US" ? o.country : null].filter(Boolean).join(", "),
          <Tag key="r" label={o.relationship} tone={RELATIONSHIP_TONE[o.relationship]} />, o.committed_amount ? money(o.committed_amount) : "", o.latest_filing_year ?? ""])} />
    </>
  );
}
