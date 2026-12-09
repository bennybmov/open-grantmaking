// Funding Landscape: who funds whom, grant by grant, from IRS e-filed returns.
//  funder --ein: reads a foundation's or charity's latest e-filed return (ProPublica names it; the IRS e-file batches hold it),
//    takes every grant paid (990-PF grants paid during the year; Schedule I grants to organizations), matches each
//    recipient to an Organization (Schedule I by EIN; 990-PF has no recipient EIN, so by name and state), and records
//    Findings: one per matched recipient ("Hale Family Foundation granted $25,000 to Riverbend Health Clinic in 2024"),
//    plus one for the return with every grant, matched or not, in its payload.
//  who-funds --org: which funders granted to an organization, from those Findings, marking the funders already in the CRM.
// Acts as the "Funding Landscape" service account. FIXTURES=<dir> reads landscape/<ein>.json and landscape/<ein>.xml instead.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Actor, type Db, all, asActor, one } from "../lib/db.ts";
import { record } from "../lib/findings.ts";
import { getJson } from "../lib/http.ts";
import { normalizeName } from "../ports/exchange/mapping.ts";
import { groups, num, text } from "../ports/exchange/xml.ts";
import { returnXml } from "../ports/exchange/irs-efile.ts";

const API = "https://projects.propublica.org/nonprofits/api/v2";
const digits = (s: string) => s.replace(/\D/g, "");
const dashed = (s: string) => `${digits(s).slice(0, 2)}-${digits(s).slice(2)}`;
const SQL_NORM = (col: string) =>
  `trim(regexp_replace(regexp_replace(regexp_replace(lower(${col}), '[^a-z0-9 ]', ' ', 'g'), '\\m(inc|llc|ltd|the|of|and|co|corp|corporation)\\M', ' ', 'g'), '\\s+', ' ', 'g'))`;

export type GrantLine = { name: string; ein: string | null; city: string | null; state: string | null; amount: number; purpose: string | null; schedule: "990-PF" | "Schedule I" };

// Every grant line in an e-filed 990 or 990-PF.
export function parseReturn(xml: string) {
  const year = Number(text(xml, "ReturnHeader", "TaxYr") ?? text(xml, "ReturnHeader", "TaxYear") ?? 0) || null;
  const funder = text(xml, "Filer", "BusinessName", "BusinessNameLine1Txt") ?? text(xml, "Filer", "BusinessName", "BusinessNameLine1");
  const lines: GrantLine[] = [];
  for (const g of groups(xml, "GrantOrContributionPdDurYrGrp")) {
    lines.push({ name: text(g, "RecipientBusinessName", "BusinessNameLine1Txt") ?? text(g, "RecipientPersonNm") ?? "Unnamed recipient", ein: null,
      city: text(g, "RecipientUSAddress", "CityNm"), state: text(g, "RecipientUSAddress", "StateAbbreviationCd"),
      amount: num(g, "Amt") ?? 0, purpose: text(g, "GrantOrContributionPurposeTxt"), schedule: "990-PF" });
  }
  for (const g of groups(xml, "RecipientTable")) {
    lines.push({ name: text(g, "RecipientBusinessName", "BusinessNameLine1Txt") ?? "Unnamed recipient", ein: text(g, "RecipientEIN"),
      city: text(g, "USAddress", "CityNm"), state: text(g, "USAddress", "StateAbbreviationCd"),
      amount: (num(g, "CashGrantAmt") ?? 0) + (num(g, "NonCashAssistanceAmt") ?? 0), purpose: text(g, "PurposeOfGrantTxt"), schedule: "Schedule I" });
  }
  return { year, funder, lines };
}

async function loadReturn(ein: string): Promise<{ profile: any; xml: string }> {
  const dir = process.env.FIXTURES;
  if (dir && existsSync(join(dir, "landscape", `${digits(ein)}.xml`))) {
    return { profile: JSON.parse(readFileSync(join(dir, "landscape", `${digits(ein)}.json`), "utf8")), xml: readFileSync(join(dir, "landscape", `${digits(ein)}.xml`), "utf8") };
  }
  const profile = await getJson<any>(`${API}/organizations/${digits(ein)}.json`);
  const objectId = profile?.organization?.latest_object_id;
  if (!objectId) throw new Error(`No e-filed return on record for EIN ${dashed(ein)}`);
  // ProPublica refuses scripted XML downloads, so the return itself comes from the IRS e-file batches.
  return { profile, xml: await returnXml(String(objectId)) };
}

export async function funder(c: Db, svc: Actor, ein: string) {
  const { profile, xml } = await loadReturn(ein);
  const parsed = parseReturn(xml);
  const funderName = parsed.funder ?? profile?.organization?.name ?? dashed(ein);
  const year = parsed.year ?? profile?.organization?.tax_period?.toString().slice(0, 4) ?? "latest";
  const funderOrg = await one(c, "select organization_id from identifiers where scheme = 'US-EIN' and replace(value, '-', '') = $1", [digits(ein)]);
  await c.query("select set_limit(0.85)");

  const matched = new Map<string, { orgId: string; orgName: string; how: string; lines: GrantLine[] }>();
  const unmatched: GrantLine[] = [];
  for (const line of parsed.lines) {
    let m = line.ein ? await one(c, "select o.id, o.name, 'EIN' as how from identifiers i join organizations o on o.id = i.organization_id where i.scheme = 'US-EIN' and replace(i.value, '-', '') = $1", [digits(line.ein)]) : null;
    if (!m) m = await one(c, `select id, name, 'name and state' as how from organizations
                              where ${SQL_NORM("name")} = $1 and (state_or_region is null or $2::text is null or upper(state_or_region) = upper($2)) and not is_own_entity limit 1`,
                         [normalizeName(line.name), line.state]);
    if (!m && line.state) m = await one(c, `select id, name, 'similar name and state' as how from organizations
                              where ${SQL_NORM("name")} % $1 and upper(state_or_region) = upper($2) and not is_own_entity order by similarity(${SQL_NORM("name")}, $1) desc limit 1`,
                         [normalizeName(line.name), line.state]);
    if (m) { const x = matched.get(m.id) ?? { orgId: m.id, orgName: m.name, how: m.how, lines: [] as GrantLine[] }; x.lines.push(line); matched.set(m.id, x); }
    else unmatched.push(line);
  }
  const total = parsed.lines.reduce((s, l) => s + l.amount, 0);
  const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
  await asActor(c, svc, async () => {
    for (const m of matched.values()) {
      const amount = m.lines.reduce((s, l) => s + l.amount, 0);
      await record(c, { key: `landscape:${digits(ein)}:${year}:${m.orgId}`, name: `${funderName} granted ${money(amount)} to ${m.orgName} in ${year}`,
        source: "propublica", kind: "registry_entry", status: "informational", organizationId: m.orgId,
        summary: m.lines.map((l) => `${money(l.amount)}${l.purpose ? ` for ${l.purpose.toLowerCase()}` : ""}`).join("; ") + ` (matched on ${m.how}).`,
        payload: { funder_ein: dashed(ein), funder_name: funderName, funder_org_id: funderOrg?.organization_id ?? null, tax_year: year, grants: m.lines } });
    }
    await record(c, { key: `landscape:${digits(ein)}:${year}`, name: `${funderName}: ${parsed.lines.length} grants, ${money(total)}, in ${year}`,
      source: "propublica", kind: "registry_entry", status: "informational", organizationId: funderOrg?.organization_id ?? null,
      summary: `${matched.size} recipients are in the CRM; ${unmatched.length} grant lines are not.`,
      payload: { funder_ein: dashed(ein), funder_name: funderName, tax_year: year, matched: [...matched.values()], unmatched } });
  });
  return { funder: funderName, year, grants: parsed.lines.length, total, matched: [...matched.values()].map((m) => `${m.orgName} (${m.how})`), unmatched: unmatched.length };
}

export async function whoFunds(c: Db, orgId: string) {
  return all(c, `
    select f.payload ->> 'funder_name' as funder, f.payload ->> 'funder_ein' as funder_ein,
           fo.name as funder_in_crm, (f.payload ->> 'tax_year') as year,
           (select sum((g ->> 'amount')::numeric) from jsonb_array_elements(f.payload -> 'grants') g) as amount,
           (select string_agg(distinct g ->> 'purpose', '; ') from jsonb_array_elements(f.payload -> 'grants') g) as purpose
    from findings f
    left join identifiers i on i.scheme = 'US-EIN' and replace(i.value, '-', '') = replace(f.payload ->> 'funder_ein', '-', '')
    left join organizations fo on fo.id = i.organization_id and fo.type = 'foundation'
    where f.organization_id = $1 and f.external_key like 'finding:landscape:%:%:%'
    order by fo.name is null, year desc`, [orgId]);
}
