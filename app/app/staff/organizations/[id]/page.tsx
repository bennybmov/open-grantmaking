// One organization: who it is, its IRS standing and filings, its people and grants, and everything found about it.
import { notFound } from "next/navigation";
import { A, Notice, PageHead, Section, Submit, Summary, Table, Tag } from "@/components/ui";
import { row, rows } from "@/lib/db";
import { day, money, tone } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { lists, words } from "@/lib/words";
import { text, utility, write } from "../../admin/_lib/act";
import { Timeline } from "../../admin/_lib/timeline";

export default async function Organization({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("staff");
  const { id } = await params, sp = await searchParams, f = s.funder, w = await words(f);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const o = await row(f,
    `select o.*, label('organizations.type', o.type) as type_label, term_label('irs_subsection_classification', o.irs_subsection) as subsection_label,
            term_label('irs_foundation', o.irs_foundation_code) as foundation_label, term_label('ntee', o.irs_ntee_code) as ntee_label,
            term_label('geography', o.country) as country_label, os.tax_status, os.tax_status_verified_date, os.sanctions_screened_date, os.ein, os.relationship,
            os.committed_amount, os.paid_amount
     from organizations o join organization_summary os on os.id = o.id where o.id = $1`, [id]);
  if (!o) notFound();
  const path = `/staff/organizations/${id}`;
  const [ids, filings, people, grants, rels, codes, docs, finds, custom, schemes, types] = await Promise.all([
    rows(f, "select scheme, value, is_primary, verified_date from identifiers where organization_id = $1 order by is_primary desc, scheme", [id]),
    rows(f, `select f.tax_year, label('filings.form_type', f.form_type) as form, f.total_revenue_amount, f.total_expenses_amount, f.total_assets_amount,
                    f.net_assets_amount, f.grants_paid_amount, (select d.link from document_links dl join documents d on d.id = dl.document_id where dl.filing_id = f.id limit 1) as pdf
             from filings f where f.organization_id = $1 order by f.tax_year desc`, [id]),
    rows(f, `select c.id, c.name, c.email, label('roles.role', r.role) as role, r.title, r.end_date from roles r join contacts c on c.id = r.contact_id
             where r.organization_id = $1 order by r.end_date nulls first, r.is_primary desc, c.name`, [id]),
    rows(f, `select s.grant_code, s.project_title, s.stage, s.stage_anchor, s.committed_amount, s.paid_amount, s.start_date, s.end_date,
                    case when e.organization_id = $1 then 'Recipient' else (select label('engagement_parties.party_role', p.party_role) from engagement_parties p where p.engagement_id = e.id and p.organization_id = $1 limit 1) end as part
             from engagements e join engagement_summary s on s.id = e.id
             where e.organization_id = $1 or exists (select 1 from engagement_parties p where p.engagement_id = e.id and p.organization_id = $1)
             order by s.start_date desc nulls first`, [id]),
    rows(f, `select label('organization_relationships.relationship', x.relationship) as rel, o2.id, o2.name, 'out' as dir from organization_relationships x join organizations o2 on o2.id = x.to_organization_id where x.from_organization_id = $1
             union all select label('organization_relationships.relationship', x.relationship), o2.id, o2.name, 'in' from organization_relationships x join organizations o2 on o2.id = x.from_organization_id where x.to_organization_id = $1`, [id]),
    rows(f, `select c.scheme, ts.name as scheme_name, c.code, term_label(c.scheme, c.code) as label, c.is_primary from classifications c
             join taxonomy_scheme ts on ts.key = c.scheme where c.organization_id = $1 order by ts.name, c.is_primary desc`, [id]),
    rows(f, `select d.name, label('documents.type', d.type) as type, d.status, d.link, d.document_date, d.expiration_date from document_links dl
             join documents d on d.id = dl.document_id where dl.organization_id = $1 order by d.document_date desc nulls last`, [id]),
    rows(f, `select id, name, label('findings.kind', kind) as kind, label('findings.source', source) as source, status, fetched_date from findings
             where organization_id = $1 order by fetched_date desc, name limit 20`, [id]),
    rows(f, "select key, label, type from field_definition where table_name = 'organizations' and is_active order by sort_order, label"),
    rows(f, "select code, name from identifier_scheme where is_enabled and 'organizations' = any(applies_to) order by code"),
    lists(f, "organizations.type"),
  ]);
  const isFoundation = o.type === "foundation" || o.irs_foundation_code === "04";

  async function pull() { "use server"; await utility(path, ["profiles", "pull", "--org", id], (r) => r.missing ? "No IRS record for that EIN; a finding was recorded." : `Pulled ${r.filings} filings. ${r.proposed.length} profile changes proposed in Findings.`); }
  async function checks() { "use server"; await utility(path, ["checks", "run", "--org", id], (r) => `Checks run: ${r.listed} listed, ${r.revoked} revoked, ${r.not_found} not found, ${r.clear} clear, ${r.possible_matches} possible sanctions matches.`); }
  async function landscape() { "use server"; await utility(path, ["landscape", "funder", "--ein", String(o!.ein)], (r) => `${r.funder}, ${r.year}: ${r.grants} grants totalling ${money(r.total)}. ${r.matched.length} recipients matched.`); }
  async function save(form: FormData) {
    "use server";
    await write(path, "Saved.", (c) => c.query(
      `update organizations set name = coalesce($2, name), legal_name = $3, type = $4, mission = $5, website = $6, city = $7, state_or_region = $8,
         domains = coalesce(string_to_array(nullif(regexp_replace($9, '\\s', '', 'g'), ''), ','), '{}') where id = $1`,
      [id, text(form, "name"), text(form, "legal_name"), text(form, "type"), text(form, "mission"), text(form, "website"), text(form, "city"), text(form, "state"), text(form, "domains") ?? ""]));
  }
  async function addId(form: FormData) {
    "use server";
    await write(path, "Identifier added.", (c) => c.query("insert into identifiers (organization_id, scheme, value, is_primary) values ($1, $2, $3, $4)",
      [id, text(form, "scheme"), text(form, "value"), !ids.some((i) => i.scheme === text(form, "scheme"))]));
  }

  return (
    <>
      <PageHead title={o.name} caption={`${o.type_label}${o.ein ? ` · EIN ${o.ein}` : ""}`}
        actions={<>
          {o.ein && <form action={pull}><Submit secondary>Pull IRS profile</Submit></form>}
          <form action={checks}><Submit secondary>Run charity and sanctions checks</Submit></form>
          {isFoundation && o.ein && <form action={landscape}><Submit secondary>Find funding landscape</Submit></form>}
        </>} />
      <Notice sp={sp} />
      <div className="grid2">
        <div>
          <Summary items={[
            ["Legal name", o.legal_name !== o.name ? o.legal_name : null], ["Mission", o.mission],
            ["Website", o.website ? <a className="govuk-link" href={o.website}>{o.website}</a> : null], ["Domains", (o.domains ?? []).join(", ")],
            ["Place", [o.city, o.state_or_region, o.country_label].filter(Boolean).join(", ")],
            ["Relationship", <Tag key="r" label={o.relationship} tone={o.relationship === "Current Grantee" ? "green" : "grey"} />],
            ["Committed", o.committed_amount ? `${money(o.committed_amount)} (${money(o.paid_amount)} paid)` : null],
            ...custom.map((c): [string, string] => [c.label, o.custom?.[c.key] === undefined ? "" : String(o.custom[c.key] === true ? "Yes" : o.custom[c.key] === false ? "No" : o.custom[c.key])]),
          ]} />
        </div>
        <div>
          <h2 className="govuk-heading-s">Tax status</h2>
          <p className="govuk-body"><Tag label={o.tax_status} tone={o.tax_status === "Revoked" ? "red" : o.tax_status === "Unknown" ? "yellow" : "green"} /></p>
          <Summary items={[
            ["Verified", o.tax_status_verified_date ? day(o.tax_status_verified_date) : "Not yet"], ["Sanctions screened", o.sanctions_screened_date ? day(o.sanctions_screened_date) : "Not yet"],
            ["Subsection", o.irs_subsection ? `${o.irs_subsection} ${o.subsection_label}` : null], ["Foundation code", o.irs_foundation_code ? `${o.irs_foundation_code} ${o.foundation_label}` : null],
            ["NTEE", o.irs_ntee_code ? `${o.irs_ntee_code} ${o.ntee_label}` : null], ["Ruling year", o.ruling_year],
          ]} />
        </div>
      </div>

      <Section title={w.engagement.many}>
        <Table head={[w.engagement.one, "Project", "Part", "Stage", "Committed", "Paid", "Term"]} numeric={[4, 5]} empty={`No ${w.engagement.many.toLowerCase()}.`}
          rows={grants.map((g) => [<A key="g" href={`/staff/grants/${g.grant_code}`}>{g.grant_code}</A>, g.project_title, g.part,
            <Tag key="s" label={g.stage} tone={tone(g.stage_anchor)} />, money(g.committed_amount), money(g.paid_amount), g.start_date ? `${day(g.start_date)} to ${day(g.end_date)}` : ""])} />
      </Section>

      <div className="grid-even">
        <Section title={w.contact.many}>
          <Table head={["Name", "Role", "Title"]} empty="No people yet."
            rows={people.map((p) => [<A key="p" href={`/staff/people/${p.id}`}>{p.name}</A>, p.end_date ? `${p.role} (ended ${day(p.end_date)})` : p.role, p.title ?? ""])} />
        </Section>
        <Section title="Relationships">
          <Table head={["Relationship", w.organization.one]} empty="None."
            rows={rels.map((r) => [r.dir === "out" ? r.rel : `${r.rel} (from)`, <A key="o" href={`/staff/organizations/${r.id}`}>{r.name}</A>])} />
        </Section>
      </div>

      <Section title="Filings">
        <Table head={["Year", "Form", "Revenue", "Expenses", "Assets", "Net assets", "Grants paid", ""]} numeric={[2, 3, 4, 5, 6]} empty="No filings yet."
          rows={filings.map((x) => [x.tax_year, x.form, money(x.total_revenue_amount), money(x.total_expenses_amount), money(x.total_assets_amount),
            money(x.net_assets_amount), money(x.grants_paid_amount), x.pdf ? <a key="p" className="govuk-link" href={x.pdf}>PDF</a> : ""])} />
      </Section>

      <div className="grid-even">
        <Section title="Identifiers">
          <Table head={["Scheme", "Value", "Verified"]} empty="None yet."
            rows={ids.map((i) => [i.scheme, i.value, i.verified_date ? day(i.verified_date) : ""])} />
          <form action={addId} className="inline-form">
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="scheme">Scheme</label>
              <select className="govuk-select" id="scheme" name="scheme">{schemes.map((x) => <option key={x.code} value={x.code}>{x.code}</option>)}</select></div>
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="value">Value</label>
              <input className="govuk-input govuk-input--width-10" id="value" name="value" required /></div>
            <Submit secondary>Add</Submit>
          </form>
        </Section>
        <Section title="Classifications">
          <Table head={["Code set", "Code", "Label"]} empty="Not classified."
            rows={codes.map((c) => [c.scheme_name, c.code, c.is_primary ? <strong key="l">{c.label}</strong> : c.label])} />
        </Section>
      </div>

      <div className="grid-even">
        <Section title="Documents">
          <Table head={["Document", "Type", "Status", "Expires"]} empty="No documents."
            rows={docs.map((d) => [<a key="d" className="govuk-link" href={d.link}>{d.name}</a>, d.type, <Tag key="s" value={d.status} />, d.expiration_date ? day(d.expiration_date) : ""])} />
        </Section>
        <Section title={w.finding.many} actions={<A href="/staff/findings">Review queue</A>}>
          <Table head={["Finding", "Source", "Status", "Date"]} empty="Nothing found yet."
            rows={finds.map((x) => [x.name, x.source, <Tag key="s" value={x.status} />, day(x.fetched_date)])} />
        </Section>
      </div>

      <Section title="Activity"><Timeline funder={f} column="organization_id" id={id} /></Section>

      <Section title="Edit">
        <form action={save}>
          <div className="grid-even">
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="name">Name</label><input className="govuk-input" id="name" name="name" defaultValue={o.name} required /></div>
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="legal_name">Legal name</label><input className="govuk-input" id="legal_name" name="legal_name" defaultValue={o.legal_name ?? ""} /></div>
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="otype">Type</label>
              <select className="govuk-select" id="otype" name="type" defaultValue={o.type ?? ""}><option value="">Not set</option>
                {(types["organizations.type"] ?? []).map(([v, lab]) => <option key={v} value={v}>{lab}</option>)}</select></div>
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="website">Website</label><input className="govuk-input" id="website" name="website" defaultValue={o.website ?? ""} /></div>
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="domains">Domains</label><input className="govuk-input" id="domains" name="domains" defaultValue={(o.domains ?? []).join(", ")} /></div>
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="city">City</label><input className="govuk-input" id="city" name="city" defaultValue={o.city ?? ""} /></div>
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="state">State or region</label><input className="govuk-input" id="state" name="state" defaultValue={o.state_or_region ?? ""} /></div>
          </div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="mission">Mission</label><textarea className="govuk-textarea" id="mission" name="mission" rows={3} defaultValue={o.mission ?? ""} /></div>
          <Submit>Save</Submit>
        </form>
      </Section>
    </>
  );
}
