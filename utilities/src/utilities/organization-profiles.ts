// Organization Profiles: a complete, current profile of any US nonprofit from ProPublica's Nonprofit Explorer
// (IRS data): EIN, IRS status codes, NTEE, ruling year, place, and every filing with its PDF.
// Filings are evidence and are written directly. Profile changes are proposed in a Finding for a person to accept.
import { type Actor, type Db, all, asActor, one } from "../lib/db.ts";
import { getJson, pause } from "../lib/http.ts";
import { record } from "../lib/findings.ts";

const API = "https://projects.propublica.org/nonprofits/api/v2";
const FORM = { 0: "990", 1: "990_ez", 2: "990_pf" } as Record<number, string>;
const FORM_LABEL = { 0: "990", 1: "990-EZ", 2: "990-PF" } as Record<number, string>;
const digits = (ein: string) => ein.replace(/\D/g, "");
const dashed = (ein: string) => `${digits(ein).slice(0, 2)}-${digits(ein).slice(2)}`;
const pad2 = (n: number | null | undefined) => (n === null || n === undefined ? null : String(n).padStart(2, "0"));
const periodEnd = (prd: number) => { const y = Math.floor(prd / 100), m = prd % 100; return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };

export async function search(name: string, state?: string) {
  const qs = new URLSearchParams({ q: name });
  if (state) qs.set("state[id]", state);
  const data = await getJson<any>(`${API}/search.json?${qs}`);
  return (data?.organizations ?? []).slice(0, 20).map((o: any) => ({
    ein: dashed(String(o.ein).padStart(9, "0")), name: o.name, city: o.city, state: o.state, ntee: o.ntee_code ?? "" }));
}

async function code(c: Db, scheme: string, value: string | null) {
  if (!value) return null;
  return (await one(c, "select 1 from taxonomy_term where scheme = $1 and code = $2", [scheme, value])) ? value : null;
}

// Pull one organization's profile and filings. The organization must already exist with its EIN.
export async function pull(c: Db, svc: Actor, orgId: string) {
  const org = await one(c, `select o.*, i.value as ein from organizations o join identifiers i on i.organization_id = o.id and i.scheme = 'US-EIN' where o.id = $1`, [orgId]);
  if (!org) throw new Error("That organization has no EIN to look up");
  const data = await getJson<any>(`${API}/organizations/${digits(org.ein)}.json`);
  if (!data?.organization) {
    return asActor(c, svc, async () => {
      await record(c, { key: `propublica:${digits(org.ein)}:missing`, name: `No IRS record for EIN ${org.ein}`, source: "propublica", kind: "registry_entry",
        status: "pending", organizationId: orgId, summary: "ProPublica has no organization for this EIN. Check the EIN or record the organization's registration another way." });
      return { filings: 0, proposed: [] as string[], missing: true };
    });
  }
  const p = data.organization;
  const proposed: Record<string, unknown> = {};
  const want = async (col: string, scheme: string | null, value: any) => {
    const v = scheme ? await code(c, scheme, value) : value;
    if (v !== null && v !== undefined && v !== "" && String(org[col] ?? "") !== String(v)) proposed[col] = v;
  };
  await want("irs_subsection", "irs_subsection_classification", p.subsection_code != null ? `${pad2(p.subsection_code)}${String(p.classification_codes ?? "1")[0]}` : null);
  await want("irs_foundation_code", "irs_foundation", pad2(p.foundation_code));
  await want("irs_ntee_code", "ntee", p.ntee_code ? String(p.ntee_code).slice(0, 3).toUpperCase() : null);
  await want("ruling_year", null, p.ruling_date ? Number(String(p.ruling_date).slice(0, 4)) : null);
  if (!org.city) await want("city", null, titleCase(p.city));
  if (!org.state_or_region) await want("state_or_region", null, p.state);
  if (!org.legal_name || org.legal_name === org.name) await want("legal_name", null, titleCase(p.name));

  return asActor(c, svc, async () => {
    const latest = (data.filings_with_data ?? [])[0];
    const findingId = await record(c, {
      key: `propublica:${digits(org.ein)}:${latest?.tax_prd ?? "profile"}`, name: `ProPublica profile for ${org.name}`, source: "propublica", kind: "registry_entry",
      organizationId: orgId, changes: proposed, summary: `${p.name}, ${titleCase(p.city)}, ${p.state}. ${(data.filings_with_data ?? []).length} filings with data.`,
      payload: { organization: p, filings: (data.filings_with_data ?? []).map((f: any) => ({ tax_prd: f.tax_prd, formtype: f.formtype, pdf_url: f.pdf_url })) } });
    let n = 0;
    for (const f of data.filings_with_data ?? []) {
      const pf = f.formtype === 2;
      const filing = await one<{ id: string }>(c,
        `insert into filings (organization_id, form_type, tax_year, tax_period_end_date, total_revenue_amount, contributions_amount, total_expenses_amount,
                              grants_paid_amount, total_assets_amount, net_assets_amount, finding_id, external_key)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         on conflict (organization_id, form_type, tax_period_end_date) do update set total_revenue_amount = excluded.total_revenue_amount,
           contributions_amount = excluded.contributions_amount, total_expenses_amount = excluded.total_expenses_amount, grants_paid_amount = excluded.grants_paid_amount,
           total_assets_amount = excluded.total_assets_amount, net_assets_amount = excluded.net_assets_amount, finding_id = excluded.finding_id
         returning id`,
        [orgId, FORM[f.formtype] ?? "990", f.tax_prd_yr, periodEnd(f.tax_prd), f.totrevenue ?? null, pf ? f.grscontrgifts : f.totcntrbgfts,
         pf ? f.totexpnspbks : f.totfuncexpns, pf ? f.contrpdpbks : null, f.totassetsend ?? null, pf ? f.tfundnworth : f.totnetassetend,
         findingId, `filing:${digits(org.ein)}:${f.tax_prd}:${f.formtype}`]);
      if (f.pdf_url) {
        const doc = await one<{ id: string }>(c,
          `insert into documents (name, type, status, link, document_date, source, external_key) values ($1, 'form_990', 'accepted', $2, $3, 'import', $4)
           on conflict (external_key) where external_key is not null do update set link = excluded.link returning id`,
          [`${org.name} Form ${FORM_LABEL[f.formtype] ?? "990"} for ${f.tax_prd_yr}`, f.pdf_url, periodEnd(f.tax_prd), `doc:990:${digits(org.ein)}:${f.tax_prd}`]);
        await c.query(`insert into document_links (document_id, filing_id) select $1, $2 where not exists (select 1 from document_links where document_id = $1 and filing_id = $2)`, [doc!.id, filing!.id]);
        await c.query(`insert into document_links (document_id, organization_id) select $1, $2 where not exists (select 1 from document_links where document_id = $1 and organization_id = $2)`, [doc!.id, orgId]);
      }
      n++;
    }
    return { filings: n, proposed: Object.keys(proposed), missing: false };
  });
}

// A person adds an organization from the IRS record: creating an organization is a deliberate human act.
export async function add(c: Db, person: Actor, svc: Actor, ein: string) {
  const data = await getJson<any>(`${API}/organizations/${digits(ein)}.json`);
  if (!data?.organization) throw new Error(`No IRS record for EIN ${ein}`);
  const exists = await one(c, "select organization_id from identifiers where scheme = 'US-EIN' and replace(value, '-', '') = $1", [digits(ein)]);
  if (exists) return { orgId: exists.organization_id, created: false, ...(await pull(c, svc, exists.organization_id)) };
  const p = data.organization;
  const orgId = await asActor(c, person, async () => {
    const o = await one<{ id: string }>(c,
      `insert into organizations (name, legal_name, type, city, state_or_region, country, external_key) values ($1, $2, $3, $4, $5, 'US', $6) returning id`,
      [titleCase(p.name), titleCase(p.name), p.foundation_code === 4 ? "foundation" : "nonprofit", titleCase(p.city), p.state, `org:ein:${digits(ein)}`]);
    await c.query("insert into identifiers (organization_id, scheme, value, is_primary, verified_date) values ($1, 'US-EIN', $2, true, current_date)", [o!.id, dashed(ein)]);
    return o!.id;
  });
  return { orgId, created: true, ...(await pull(c, svc, orgId)) };
}

// Every organization with an EIN, politely spaced.
export async function pullAll(c: Db, svc: Actor) {
  const orgs = await all<{ id: string; name: string }>(c,
    "select o.id, o.name from organizations o join identifiers i on i.organization_id = o.id and i.scheme = 'US-EIN' where not o.is_own_entity order by o.name");
  const out = [];
  for (const o of orgs) { out.push({ name: o.name, ...(await pull(c, svc, o.id)) }); await pause(400); }
  return out;
}

function titleCase(s?: string | null) {
  if (!s) return s ?? null;
  return s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(Of|And|For|The|In|On|At)\b/g, (m) => m.toLowerCase())
    .replace(/\b(Llc|Usa|Ymca|Ywca)\b/g, (m) => m.toUpperCase());
}
