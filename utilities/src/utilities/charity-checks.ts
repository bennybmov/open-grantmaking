// Charity and Sanctions Checks.
//  Exemption status: IRS Publication 78 (eligible to receive deductible gifts) and the Auto-Revocation List, matched on EIN.
//  Sanctions: the US Treasury OFAC SDN list and its aliases, screened against organization and people names by similarity.
// A clear result is an informational Finding (the evidence); a revocation is recorded as fact; anything uncertain waits for a person.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { type Actor, type Db, all, asActor } from "../lib/db.ts";
import { cached } from "../lib/http.ts";
import { record } from "../lib/findings.ts";

const PUB78 = "https://apps.irs.gov/pub/epostcard/data-download-pub78.zip";
const REVOKED = "https://apps.irs.gov/pub/epostcard/data-download-revocation.zip";
const SDN = ["https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.CSV", "https://www.treasury.gov/ofac/downloads/sdn.csv"];
const ALT = ["https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/ALT.CSV", "https://www.treasury.gov/ofac/downloads/alt.csv"];
const digits = (s: string) => s.replace(/\D/g, "");
const today = () => new Date().toISOString().slice(0, 10);

function unzipText(zipPath: string): string {
  return execFileSync("unzip", ["-p", zipPath], { maxBuffer: 1 << 30 }).toString("latin1");
}

async function firstOk(urls: string[], name: string) {
  let last: unknown;
  for (const u of urls) { try { return await cached(u, name, 24); } catch (e) { last = e; } }
  throw last;
}

// Lines of an IRS pipe file whose first field is one of our EINs.
function irsRows(text: string, eins: Set<string>) {
  const out = new Map<string, string[]>();
  for (const line of text.split(/\r?\n/)) {
    const bar = line.indexOf("|");
    if (bar < 0) continue;
    const ein = digits(line.slice(0, bar));
    if (eins.has(ein)) out.set(ein, line.split("|"));
  }
  return out;
}

// Minimal CSV parsing for Treasury's quoted files.
function csvRows(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true; else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; } else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export async function run(c: Db, svc: Actor, orgId?: string) {
  const orgs = await all<{ id: string; name: string; legal_name: string | null; ein: string | null }>(c,
    `select o.id, o.name, o.legal_name, (select i.value from identifiers i where i.organization_id = o.id and i.scheme = 'US-EIN' limit 1) as ein
     from organizations o where not o.is_own_entity ${orgId ? "and o.id = $1" : ""}`, orgId ? [orgId] : []);
  const people = orgId ? [] : await all<{ id: string; name: string }>(c,
    `select c.id, c.name from contacts c where not exists (select 1 from contact_summary s where s.id = c.id and s.relationship in ('Staff', 'Board'))`);

  // ---------- exemption status ----------
  const eins = new Set(orgs.filter((o) => o.ein).map((o) => digits(o.ein!)));
  const pub78 = irsRows(unzipText(await cached(PUB78, "pub78.zip", 168)), eins);
  const revoked = irsRows(unzipText(await cached(REVOKED, "revocation.zip", 168)), eins);

  // ---------- sanctions list into a temporary table, so Postgres does the fuzzy matching ----------
  const sdn = csvRows(readFileSync(await firstOk(SDN, "sdn.csv"), "latin1"));
  const alt = csvRows(readFileSync(await firstOk(ALT, "alt.csv"), "latin1"));
  await c.query("create temp table if not exists sdn_names (ent_num text, name text, sdn_type text, program text, norm text) on commit preserve rows");
  await c.query("truncate sdn_names");
  const types = new Map(sdn.map((r) => [r[0], r[2]]));
  const entries: [string, string, string, string][] = [
    ...sdn.filter((r) => r[1]).map((r) => [r[0], r[1], r[2], r[3]] as [string, string, string, string]),
    ...alt.filter((r) => r[3]).map((r) => [r[0], r[3], types.get(r[0]) ?? "", "alias"] as [string, string, string, string])];
  for (let i = 0; i < entries.length; i += 2000) {
    const chunk = entries.slice(i, i + 2000);
    await c.query(`insert into sdn_names (ent_num, name, sdn_type, program)
                   select * from unnest($1::text[], $2::text[], $3::text[], $4::text[])`,
      [chunk.map((e) => e[0]), chunk.map((e) => e[1]), chunk.map((e) => e[2]), chunk.map((e) => e[3])]);
  }
  await c.query(`update sdn_names set norm = trim(regexp_replace(regexp_replace(upper(name), '[^A-Z0-9 ]', ' ', 'g'),
                   '\\m(INC|LLC|LTD|CORP|CORPORATION|CO|COMPANY|FOUNDATION|THE|OF|AND)\\M', '', 'g'))`);
  await c.query("create index if not exists sdn_norm_trgm on sdn_names using gin (norm gin_trgm_ops)");
  await c.query("select set_limit(0.6)");

  async function screen(name: string, individual: boolean) {
    return all(c,
      `with q as (select trim(regexp_replace(regexp_replace(upper($1), '[^A-Z0-9 ]', ' ', 'g'),
                   '\\m(INC|LLC|LTD|CORP|CORPORATION|CO|COMPANY|FOUNDATION|THE|OF|AND)\\M', '', 'g')) as norm)
       select s.ent_num, s.name, s.sdn_type, s.program, round(similarity(s.norm, q.norm)::numeric * 100) as score
       from sdn_names s, q where s.norm % q.norm and ($2 or coalesce(s.sdn_type, '') not in ('individual', '"individual"'))
       order by score desc limit 5`, [name, individual]);
  }

  const summary = { organizations: orgs.length, people: people.length, listed: 0, revoked: 0, not_found: 0, clear: 0, possible_matches: 0 };
  await asActor(c, svc, async () => {
    for (const o of orgs) {
      if (o.ein) {
        const e = digits(o.ein), rev = revoked.get(e), pub = pub78.get(e);
        if (rev && !rev[11]?.trim()) {
          await record(c, { key: `revocation:${e}:${rev[9]}`, name: `${o.name} on the IRS auto-revocation list`, source: "irs_auto_revocation",
            kind: "exemption_status", status: "accepted", organizationId: o.id, summary: `Exemption revoked ${rev[9]}, posted ${rev[10]}.`, payload: rev });
          summary.revoked++;
        } else if (pub) {
          await record(c, { key: `pub78:${e}:${today()}`, name: `${o.name} listed in Publication 78`, source: "irs_pub_78", kind: "exemption_status",
            status: "informational", organizationId: o.id, summary: `Deductibility codes: ${pub[5] ?? ""}`, payload: pub });
          summary.listed++;
        } else {
          await record(c, { key: `pub78:${e}:missing:${today()}`, name: `${o.name} not found in Publication 78`, source: "irs_pub_78", kind: "exemption_status",
            status: "pending", organizationId: o.id,
            summary: "Not listed as eligible to receive deductible gifts. Common reasons: a church, a new organization, a group exemption, or a wrong EIN. Confirm before approval." });
          summary.not_found++;
        }
      }
      const hits = [...await screen(o.name, false), ...(o.legal_name && o.legal_name !== o.name ? await screen(o.legal_name, false) : [])];
      await screened(o.id, null, o.name, hits);
    }
    for (const p of people) await screened(null, p.id, p.name, await screen(p.name, true));
  });

  async function screened(orgIdArg: string | null, contactId: string | null, name: string, hits: any[]) {
    const id = orgIdArg ?? contactId;
    if (!hits.length) {
      await record(c, { key: `ofac:${id}:${today()}`, name: `${name}: no sanctions match`, source: "ofac", kind: "sanctions_screen", status: "informational",
        organizationId: orgIdArg, contactId, summary: "Screened against the OFAC SDN list and aliases." });
      summary.clear++;
    } else {
      await record(c, { key: `ofac:${id}:${today()}`, name: `${name}: possible sanctions match`, source: "ofac", kind: "sanctions_screen", status: "pending",
        organizationId: orgIdArg, contactId, confidence: Number(hits[0].score),
        summary: `Closest: ${hits[0].name} (${hits[0].program}), ${hits[0].score}% similar. A person must clear or confirm before approval.`, payload: hits });
      summary.possible_matches++;
    }
  }
  return summary;
}
