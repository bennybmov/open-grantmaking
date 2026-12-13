// Data Exchange, export: publishes awarded grants in the field's shared formats, so a funder's data reaches the rest of
// the sector without retyping. Every figure comes from the derived views (engagement_summary, disbursement_facts,
// classification_facts), never recomputed here.
//   360Giving JSON (Data Standard 1.4.3), Candid's grants-sharing CSV, and IATI activity XML 2.03.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Db, all, one } from "../lib/db.ts";
import { esc } from "../ports/exchange/xml.ts";

const AWARDED = "('approved', 'active', 'paused', 'complete')";
const digits = (s: string) => s.replace(/\D/g, "");

type Grant = Record<string, any>;

async function grants(c: Db): Promise<Grant[]> {
  return all(c, `
    select s.*, e.purpose, e.grant_type as grant_type_value, e.organization_id, e.recipient_contact_id, e.application_program_id, e.updated_at,
           o.name as org_name, o.city, o.state_or_region, o.country, o.type as org_type, o.irs_ntee_code, o.website,
           (select i.value from identifiers i where i.engagement_id = e.id and i.scheme = '360G' limit 1) as public_id
    from engagement_summary s join engagements e on e.id = s.id left join organizations o on o.id = e.organization_id
    where s.stage_anchor in ${AWARDED} order by s.grant_code`);
}

// An organization's org-id.guide identifier: US-EIN-…, GB-CHC-… and so on; a local id when it has none.
async function orgIds(c: Db, prefix: string) {
  const rows = await all(c, `select organization_id, scheme, value from identifiers where organization_id is not null
                             order by organization_id, case scheme when 'US-EIN' then 0 when 'GB-CHC' then 1 when 'GB-COH' then 2 else 3 end`);
  const ids = new Map<string, { id: string; charity?: string; company?: string }>();
  for (const r of rows) {
    if (!ids.has(r.organization_id) && /^[A-Z]{2}-[A-Z_]+$/.test(r.scheme))
      ids.set(r.organization_id, { id: `${r.scheme}-${r.scheme === "US-EIN" ? digits(r.value) : r.value}` });
    const x = ids.get(r.organization_id);
    if (x && r.scheme === "GB-CHC") x.charity = r.value;
    if (x && r.scheme === "GB-COH") x.company = r.value;
  }
  return (orgId: string) => ids.get(orgId) ?? { id: `360G-${prefix}-ORG-${orgId.slice(0, 8)}` };
}

async function context(c: Db) {
  const prefix = ((await one(c, "select value #>> '{}' as v from setting where key = '360giving_prefix'"))?.v
    ?? (await one(c, "select lower(value #>> '{}') as v from setting where key = 'grant_code_prefix'"))?.v ?? "grants") as string;
  const funder = await one(c, "select id, name, city, state_or_region, country, website from organizations where is_own_entity order by created_at limit 1");
  const fyStart = Number((await one(c, "select value #>> '{}' as v from setting where key = 'fiscal_year_start_month'"))?.v ?? 1);
  const codes = await all(c, "select engagement_id, scheme, code, label, is_primary from classification_facts");
  const paid = await all(c, "select id, engagement_id, amount, original_amount, paid_date, scheduled_date, fiscal_year, type, counts_as_paid, counts_as_committed, payee from disbursement_facts where stage_anchor in " + AWARDED);
  const base = (await one(c, "select value #>> '{}' as v from setting where key = 'base_currency'"))?.v ?? "USD";
  const schemes = new Map((await all(c, "select key, name from taxonomy_scheme")).map((r) => [r.key, r.name]));
  const maps = new Map((await all(c, "select from_scheme || ':' || from_code as k, to_code from term_mapping where from_scheme like 'list:%'")).map((r) => [r.k, r.to_code]));
  // A grant made in another currency reports its amounts in that currency: the payments' original amounts.
  const inGrantCurrency = (g: Grant, d: { amount: string; original_amount: string | null }) =>
    g.currency !== base && d.original_amount !== null ? Number(d.original_amount) : Number(d.amount);
  const committed = (g: Grant) => g.currency === base ? Number(g.committed_amount)
    : paid.filter((d) => d.engagement_id === g.id && d.counts_as_committed).reduce((s, d) => s + inGrantCurrency(g, d), 0);
  return { prefix, funder, fyStart, codes, paid, schemes, maps, base, inGrantCurrency, committed, org: await orgIds(c, prefix) };
}

const country = (code: string) => (/^[A-Z]{2}$/.test(code) ? code : /^[A-Z]{2}-/.test(code) ? code.slice(0, 2) : undefined);

// ---------- 360Giving ----------
export async function to360Giving(c: Db) {
  const x = await context(c);
  const out: any[] = [], skipped: string[] = [];
  for (const g of await grants(c)) {
    if (!g.approved_date) { skipped.push(`${g.grant_code}: no approval on record, so no award date`); continue; }
    const id = g.public_id ?? `360G-${x.prefix}-${g.grant_code}`;
    const codes = x.codes.filter((k) => k.engagement_id === g.id);
    const grant: any = {
      id, title: g.project_title ?? g.grant_code, description: g.purpose ?? g.project_title ?? g.grant_code, currency: g.currency,
      amountAwarded: x.committed(g), awardDate: g.approved_date,
      fundingOrganization: [{ id: x.org(x.funder.id).id, name: x.funder.name }],
      grantProgramme: g.program ? [{ code: g.program.toLowerCase().replace(/[^a-z0-9]+/g, "-"), title: g.program }] : undefined,
      fromOpenCall: g.application_program_id ? "Yes" : "No",
      dateModified: new Date(g.updated_at).toISOString(),
    };
    if (g.requested_amount !== null && g.currency === x.base) grant.amountAppliedFor = Number(g.requested_amount);
    const paidTx = x.paid.filter((d) => d.engagement_id === g.id && d.counts_as_paid);
    if (paidTx.length) grant.amountDisbursed = paidTx.reduce((s, d) => s + x.inGrantCurrency(g, d), 0);
    if (g.start_date || g.end_date) grant.plannedDates = [{ startDate: g.start_date ?? undefined, endDate: g.end_date ?? undefined }];
    if (g.organization_id) {
      const oid = x.org(g.organization_id);
      grant.recipientOrganization = [{ id: oid.id, name: g.org_name, charityNumber: oid.charity, companyNumber: oid.company,
        addressLocality: g.city ?? undefined, addressRegion: g.state_or_region ?? undefined, addressCountry: g.country ?? undefined, url: g.website ?? undefined }];
    } else grant.recipientIndividual = { id: `360G-${x.prefix}-IND-${g.id.slice(0, 8)}`, name: "Individual recipient" };
    const cls = codes.filter((k) => !["geography", "location_scope"].includes(k.scheme));
    if (cls.length) grant.classifications = cls.map((k) => ({ vocabulary: x.schemes.get(k.scheme) ?? k.scheme, code: k.code, title: k.label }));
    const places = codes.filter((k) => k.scheme === "geography");
    if (places.length) grant.beneficiaryLocation = places.map((k) => ({ name: k.label, countryCode: country(k.code), geoCode: k.code,
                                                                         geoCodeType: /^[A-Z]{2}-/.test(k.code) ? "ISO 3166-2" : undefined }));
    const scope = codes.find((k) => k.scheme === "location_scope");
    if (scope) grant.locationScope = scope.code;
    const tx = x.paid.filter((d) => d.engagement_id === g.id && d.counts_as_paid);
    if (tx.length) grant.disbursementTransaction = tx.map((d) => ({ id: `${id}-${d.id.slice(0, 8)}`, transactionDate: d.paid_date, value: x.inGrantCurrency(g, d), currency: g.currency }));
    out.push(JSON.parse(JSON.stringify(grant)));   // drops undefined fields
  }
  return { data: { grants: out }, skipped };
}

// A small JSON Schema check for the parts the 360Giving schema uses: $ref, type, required, properties, items, minItems,
// enum, pattern and oneOf. oneOf is read as "at least one", because format is not checked here.
export function validate360(data: { grants: any[] }) {
  const schema = JSON.parse(readFileSync(join(import.meta.dirname, "../../../reference/source/360giving-schema-1.4.3.json"), "utf8"));
  const errors: string[] = [];
  const types: Record<string, (v: any) => boolean> = { string: (v) => typeof v === "string", number: (v) => typeof v === "number", integer: Number.isInteger,
    boolean: (v) => typeof v === "boolean", array: Array.isArray, object: (v) => v && typeof v === "object" && !Array.isArray(v) };
  const check = (s: any, v: any, path: string): string[] => {
    if (s.$ref) s = s.$ref.split("/").slice(1).reduce((o: any, k: string) => o[k], schema);
    const errs: string[] = [];
    const t = s.type;
    if (t && !(Array.isArray(t) ? t : [t]).some((x: string) => types[x]?.(v))) return [`${path} should be ${t}`];
    if (s.enum && !s.enum.includes(v)) errs.push(`${path} should be one of ${s.enum.join(", ")}`);
    if (s.pattern && typeof v === "string" && !new RegExp(s.pattern).test(v)) errs.push(`${path} does not match ${s.pattern}`);
    if (s.oneOf && !s.oneOf.some((alt: any) => check({ ...s, oneOf: undefined, ...alt }, v, path).length === 0)) errs.push(`${path} matches none of the allowed shapes`);
    if (Array.isArray(v)) { if (s.minItems && v.length < s.minItems) errs.push(`${path} needs ${s.minItems}+ items`); if (s.items) v.forEach((x, i) => errs.push(...check(s.items, x, `${path}[${i}]`))); }
    if (types.object(v)) {
      for (const r of s.required ?? []) if (v[r] === undefined) errs.push(`${path}.${r} is required`);
      for (const [k, sub] of Object.entries(s.properties ?? {})) if (v[k] !== undefined) errs.push(...check(sub, v[k], `${path}.${k}`));
    }
    return errs;
  };
  data.grants.forEach((g, i) => errors.push(...check(schema, g, `grants[${i}]`)));
  return errors;
}

// ---------- Candid grants-sharing CSV ----------
const CANDID_COLUMNS = ["Transaction ID", "Recipient Name", "Recipient Street Address", "Recipient City", "Recipient State/Province", "Recipient Country",
  "Recipient EIN / International ID", "Grant Currency", "Grant Amount", "Amount Type", "Fiscal Year", "Grant Title", "Grant Description", "Grant Program Area",
  "Grant Subject(s)", "Grant Population(s) Served", "Grant Support Strategies", "Transaction Type", "Geographic Area Served", "Grant Start Date", "Grant End Date"];

export async function toCandid(c: Db, amountType: "authorized" | "paid" = "authorized") {
  const x = await context(c);
  const ein = async (orgId: string) => (await one(c, "select value from identifiers where organization_id = $1 and scheme in ('US-EIN', 'GB-CHC', 'CA-CRA_ACR') order by scheme = 'US-EIN' desc limit 1", [orgId]))?.value ?? "";
  const rows: string[][] = [];
  for (const g of await grants(c)) {
    const codes = x.codes.filter((k) => k.engagement_id === g.id);
    const list = (scheme: string) => codes.filter((k) => k.scheme === scheme).map((k) => k.code).join("; ");
    const txTypes = [...new Set(x.paid.filter((d) => d.engagement_id === g.id && d.counts_as_committed).map((d) => x.maps.get(`list:disbursements.type:${typeValue(d.type)}`)).filter(Boolean))].join("; ");
    const base = (amount: number, fy: number | null) => [g.grant_code, g.organization_id ? g.org_name : "Individual recipient", "", g.city ?? "", g.state_or_region ?? "",
      g.country ?? "", g.organization_id ? "" : "", g.currency, amount.toFixed(2), amountType === "paid" ? "Paid" : "Authorized", fy?.toString() ?? "",
      g.project_title ?? "", g.purpose ?? "", g.program ?? "", list("pcs_subject"), list("pcs_population"),
      g.grant_type_value ? x.maps.get(`list:engagements.grant_type:${g.grant_type_value}`) ?? "" : "", txTypes,
      codes.filter((k) => k.scheme === "geography").map((k) => k.label).join("; "), g.start_date ?? "", g.end_date ?? ""];
    const id = g.organization_id ? await ein(g.organization_id) : "";
    if (amountType === "authorized") { const r = base(x.committed(g), g.approved_fiscal_year); r[6] = id; rows.push(r); }
    else {
      const byYear = new Map<number, number>();
      for (const d of x.paid.filter((d) => d.engagement_id === g.id && d.counts_as_paid)) byYear.set(d.fiscal_year, (byYear.get(d.fiscal_year) ?? 0) + x.inGrantCurrency(g, d));
      for (const [fy, amt] of byYear) { const r = base(amt, fy); r[6] = id; rows.push(r); }
    }
  }
  const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return { csv: [CANDID_COLUMNS, ...rows].map((r) => r.map(cell).join(",")).join("\n") + "\n", rows: rows.length };
}
// disbursement_facts carries the list label; the crosswalk is keyed by the stable value.
const typeValue = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, "_");

// ---------- IATI activity XML 2.03 ----------
const IATI_STATUS: Record<string, string> = { approved: "2", active: "2", paused: "6", complete: "4" };
const IATI_ORG_TYPE: Record<string, string> = { university: "80", school: "80", company: "70", foundation: "60", government: "10" };

export async function toIati(c: Db) {
  const x = await context(c);
  const ref = x.org(x.funder.id).id;
  const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const fyBounds = (fy: number) => {
    const startYear = x.fyStart === 1 ? fy : fy - 1;
    const s = new Date(Date.UTC(startYear, x.fyStart - 1, 1)), e = new Date(Date.UTC(startYear + 1, x.fyStart - 1, 0));
    return [s.toISOString().slice(0, 10), e.toISOString().slice(0, 10)];
  };
  const acts: string[] = [];
  for (const g of await grants(c)) {
    const codes = x.codes.filter((k) => k.engagement_id === g.id);
    const ctry = codes.map((k) => k.scheme === "geography" ? country(k.code) : undefined).find(Boolean) ?? g.country ?? "US";
    const recipient = g.organization_id ? x.org(g.organization_id) : null;
    const dis = x.paid.filter((d) => d.engagement_id === g.id);
    const budgets = new Map<number, number>();
    for (const d of dis.filter((d) => d.counts_as_committed && d.fiscal_year)) budgets.set(d.fiscal_year, (budgets.get(d.fiscal_year) ?? 0) + x.inGrantCurrency(g, d));
    const vd = g.approved_date ?? g.start_date ?? now.slice(0, 10);
    acts.push(`  <iati-activity last-updated-datetime="${new Date(g.updated_at).toISOString().replace(/\.\d+Z$/, "Z")}" default-currency="${esc(g.currency)}" xml:lang="en">
    <iati-identifier>${esc(`${ref}-${g.grant_code}`)}</iati-identifier>
    <reporting-org ref="${esc(ref)}" type="60"><narrative>${esc(x.funder.name)}</narrative></reporting-org>
    <title><narrative>${esc(g.project_title ?? g.grant_code)}</narrative></title>
    <description type="1"><narrative>${esc(g.purpose ?? g.project_title ?? g.grant_code)}</narrative></description>
    <participating-org ref="${esc(ref)}" role="1" type="60"><narrative>${esc(x.funder.name)}</narrative></participating-org>
    <participating-org ${recipient ? `ref="${esc(recipient.id)}" ` : ""}role="4" type="${IATI_ORG_TYPE[g.org_type] ?? "22"}"><narrative>${esc(g.organization_id ? g.org_name : "Individual recipient")}</narrative></participating-org>
    <activity-status code="${IATI_STATUS[g.stage_anchor] ?? "2"}"/>
${g.start_date ? `    <activity-date type="1" iso-date="${g.start_date}"/>\n` : ""}${g.start_date && g.stage_anchor !== "approved" ? `    <activity-date type="2" iso-date="${g.start_date}"/>\n` : ""}${g.end_date ? `    <activity-date type="${g.stage_anchor === "complete" ? "4" : "3"}" iso-date="${g.end_date}"/>\n` : ""}    <recipient-country code="${esc(ctry)}" percentage="100"/>
    ${g.irs_ntee_code ? `<sector vocabulary="5" code="${esc(g.irs_ntee_code)}" percentage="100"/>` : `<sector vocabulary="99" code="${esc((g.program ?? "grants").toLowerCase().replace(/[^a-z0-9]+/g, "-"))}" percentage="100"><narrative>${esc(g.program ?? "Grants")}</narrative></sector>`}
${[...budgets].map(([fy, amt]) => { const [s, e] = fyBounds(fy); return `    <budget type="1" status="2"><period-start iso-date="${s}"/><period-end iso-date="${e}"/><value currency="${esc(g.currency)}" value-date="${s}">${amt.toFixed(2)}</value></budget>`; }).join("\n")}
    <transaction><transaction-type code="2"/><transaction-date iso-date="${vd}"/><value currency="${esc(g.currency)}" value-date="${vd}">${x.committed(g).toFixed(2)}</value></transaction>
${dis.filter((d) => d.counts_as_paid).map((d) => `    <transaction><transaction-type code="3"/><transaction-date iso-date="${d.paid_date}"/><value currency="${esc(g.currency)}" value-date="${d.paid_date}">${x.inGrantCurrency(g, d).toFixed(2)}</value><receiver-org${recipient ? ` ref="${esc(recipient.id)}"` : ""}><narrative>${esc(d.payee ?? "")}</narrative></receiver-org></transaction>`).join("\n")}
  </iati-activity>`.replace(/\n\n+/g, "\n"));
  }
  return { xml: `<?xml version="1.0" encoding="UTF-8"?>\n<iati-activities version="2.03" generated-datetime="${now}">\n${acts.join("\n")}\n</iati-activities>\n`, activities: acts.length };
}
