// Data Exchange, import: brings organizations, contacts, grants, payments and reports in from a spreadsheet export (one flat
// file, or a folder of related files, one per object) or an Airtable base through a mapping file. Acts as the "Data Exchange" service account.
//  - Matches before it creates: an earlier import's External Key, then EIN, then domain or email, then the exact name.
//  - Anything ambiguous (a near-identical name, a list value the mapping does not cover, an unknown program, a row that
//    fails a rule) becomes a pending Finding for a person, and that row is skipped. It never guesses.
//  - Every created row gets the External Key import:<source>:<source id>, so a rerun matches instead of duplicating.
//  - History: stage history, closed dates and acceptance dates come from the audit log, so each imported record's
//    audit entry is dated from the record itself (the mapped stage date, else its start or end date).
//  - Dry run by default: everything runs inside a transaction that is rolled back. --apply commits.
import { type Actor, type Db, all, one } from "../lib/db.ts";
import { record } from "../lib/findings.ts";
import { type Mapping, type ObjectSpec, type SourceRow, type ValueSpec, convert, domainOf, normalizeName } from "../ports/exchange/mapping.ts";
import { readAirtable, readCsv } from "../ports/exchange/readers.ts";
import { statSync } from "node:fs";
import { dirname, join } from "node:path";

type Counts = { created: number; matched: number; skipped: number };
type Plan = { source: string; applied: boolean; organizations: Counts; contacts: Counts; engagements: Counts; disbursements: Counts; reports: Counts;
              findings: string[]; created: string[] };

const SQL_NORM = (col: string) =>
  `trim(regexp_replace(regexp_replace(regexp_replace(lower(${col}), '[^a-z0-9 ]', ' ', 'g'), '\\m(inc|llc|ltd|the|of|and|co|corp|corporation)\\M', ' ', 'g'), '\\s+', ' ', 'g'))`;
const ACTIVE_ANCHORS = new Set(["approved", "active", "paused", "complete"]);

export async function runImport(c: Db, svc: Actor, m: Mapping, file: string | undefined, apply: boolean): Promise<Plan> {
  const counts = () => ({ created: 0, matched: 0, skipped: 0 });
  const plan: Plan = { source: m.source, applied: apply, organizations: counts(), contacts: counts(), engagements: counts(), disbursements: counts(),
                       reports: counts(), findings: [], created: [] };
  const key = (obj: string, id: string) => `import:${m.source}:${obj}:${id}`;

  // ---------- read the source ----------
  const tables = new Map<string, SourceRow[]>();
  const rowsFor = async (spec?: ObjectSpec): Promise<SourceRow[]> => {
    if (!spec) return [];
    if (m.reader.type === "csv") {
      if (!file) throw new Error("A CSV mapping needs --file: one flat CSV, or the folder holding one CSV per object");
      // Related exports (Salesforce, Fluxx, most systems): each object names its file, and --file is their folder.
      // Links then work as they do for Airtable: {"link": "AccountId"} finds the organization whose "id" column held that value.
      if (spec.table) {
        const path = statSync(file).isDirectory() ? join(file, spec.table) : join(dirname(file), spec.table);
        if (!tables.has(spec.table)) tables.set(spec.table, readCsv(path));
        return tables.get(spec.table)!;
      }
      if (statSync(file).isDirectory()) throw new Error("This mapping reads one flat CSV: pass the file, not a folder, or name each object's file with \"table\"");
      if (!tables.has("_csv")) tables.set("_csv", readCsv(file));
      return tables.get("_csv")!;
    }
    if (!spec.table) throw new Error("Each object in an Airtable mapping names its table");
    if (!tables.has(spec.table)) tables.set(spec.table, await readAirtable(m.reader, spec.table));
    return tables.get(spec.table)!;
  };
  // Pre-load tables that links are resolved against.
  for (const spec of [m.organizations, m.contacts, m.engagements, ...(m.disbursements ?? []), ...(m.reports ?? [])])
    for (const v of Object.values(spec?.fields ?? {}))
      if (typeof v === "object" && v.lookup && m.reader.type === "airtable" && !tables.has(v.lookup.table)) tables.set(v.lookup.table, await readAirtable(m.reader, v.lookup.table));

  // Where each source row landed, by object: source id → model id. A flat CSV also keeps the row's own results.
  const landed = { organizations: new Map<string, string | null>(), contacts: new Map<string, string | null>(), engagements: new Map<string, string | null>(),
                   disbursements: new Map<string, string | null>() };
  const byRow = { organizations: new Map<number, string | null>(), contacts: new Map<number, string | null>(), engagements: new Map<number, string | null>() };

  const raw = (spec: ValueSpec | undefined, row: SourceRow) => {
    if (spec === undefined) return undefined;
    if (typeof spec === "string") return row.values[spec];
    if (spec.column) return row.values[spec.column];
    if (spec.link) return row.values[spec.link];
    return spec.default;
  };
  const val = (o: ObjectSpec, field: string, row: SourceRow): any => {
    const spec = o.fields[field];
    if (spec === undefined) return undefined;
    let v: any = raw(spec, row);
    if (typeof spec === "object" && spec.lookup) {
      const ids = Array.isArray(v) ? v : v ? [v] : [];
      const target = tables.get(spec.lookup.table)?.find((r) => ids.includes(r.id));
      v = target ? target.values[spec.lookup.field] : undefined;
    }
    v = convert(v, typeof spec === "object" ? spec.type : undefined, m.dateFormat);
    if (v === undefined && typeof spec === "object" && spec.default !== undefined) v = spec.default;
    if (v !== undefined && typeof spec === "object" && spec.values) {
      const mapped = spec.values[String(v)] ?? spec.values[String(v).toLowerCase()];
      if (mapped === undefined) throw new UnknownValue(field, String(v));
      v = mapped;
    }
    return v;
  };
  const sourceId = (o: ObjectSpec, row: SourceRow) => String((o.id ? convert(raw(o.id, row), "text") : undefined) ?? row.id);
  const linked = (o: ObjectSpec, field: string, row: SourceRow, map: Map<string, string | null>, rowMap?: Map<number, string | null>) => {
    const spec = o.fields[field];
    if (spec && typeof spec === "object" && spec.link) {
      const ids = row.values[spec.link];
      const first = Array.isArray(ids) ? ids[0] : ids;
      return first ? map.get(String(first)) : undefined;
    }
    return rowMap?.get(row.index);
  };

  // ---------- reference data ----------
  const options = new Set((await all(c, "select list || ':' || value as k from option where is_active")).map((r) => r.k));
  const isOption = (list: string, v: unknown) => v === undefined || v === null || options.has(`${list}:${v}`);
  const strategic_areas = new Map((await all(c, "select lower(name) as n, id from strategic_areas")).map((r) => [r.n, r.id]));
  const payer = (await one(c, "select id from organizations where is_own_entity order by created_at limit 1"))?.id ?? null;

  await c.query("begin");
  await c.query("select set_config('app.user_id', $1, true), set_config('app.actor', $2, true)", [svc.userId, svc.name]);
  await c.query("select set_limit(0.6)");

  // Each row runs inside a savepoint, so one bad row becomes a Finding without undoing the rest.
  const guarded = async (label: string, row: SourceRow, findingKey: string, fn: () => Promise<void>, about?: { organizationId?: string | null }) => {
    await c.query("savepoint row");
    try { await fn(); await c.query("release savepoint row"); return true; }
    catch (e: any) {
      await c.query("rollback to savepoint row");
      const reason = e instanceof UnknownValue ? `"${e.value}" is not a value the mapping covers for ${e.field}. Add it to the mapping's value map and rerun.` : e.message;
      await flag(findingKey, `Import row ${row.id}: ${label} not imported`, "import_problem", reason, about?.organizationId ?? null, row);
      return false;
    }
  };
  const flag = async (k: string, name: string, kind: string, summary: string, orgId: string | null, row: SourceRow) => {
    await record(c, { key: k, name, source: "import", kind, status: "pending", organizationId: orgId, summary, payload: { source: m.source, row: row.id, values: row.values } });
    plan.findings.push(`${name}: ${summary}`);
  };
  const backdate = (table: string, id: string, when: string | null | undefined) => when
    ? c.query(`update audit_log set at = $3::date + interval '9 hours' where table_name = $1 and row_id = $2 and action = 'INSERT'`, [table, id, when])
    : Promise.resolve();

  try {
    // ---------- organizations ----------
    const os = m.organizations;
    for (const row of await rowsFor(os)) {
      if (!os || (os.when && !row.values[os.when])) continue;
      const sid = sourceId(os, row);
      await guarded("organization", row, key("organizations", `${sid}:error`), async () => {
        const name = val(os, "name", row);
        if (!name) throw new Error("No organization name");
        const ein = val(os, "ein", row) ? String(val(os, "ein", row)).replace(/\D/g, "").replace(/^(\d{2})(\d{7})$/, "$1-$2") : null;
        const website = val(os, "website", row);
        const contactEmail = m.contacts ? val(m.contacts, "email", row) : undefined;
        const domain = domainOf(website) ?? (m.reader.type === "csv" ? domainOf(contactEmail) : null);
        const match = await one(c, `
          select id, 'earlier import' as how from organizations where external_key = $1
          union all select organization_id, 'EIN' from identifiers where scheme = 'US-EIN' and $2::text is not null and replace(value, '-', '') = replace($2, '-', '')
          union all select id, 'domain' from organizations where $3::text is not null and domains @> array[$3::text] and not is_own_entity
          union all select id, 'name' from organizations where ${SQL_NORM("name")} = $4
          limit 1`, [key("organizations", sid), ein, domain, normalizeName(name)]);
        if (match) {
          landed.organizations.set(sid, match.id); byRow.organizations.set(row.index, match.id); plan.organizations.matched++; return;
        }
        const near = await one(c, `select id, name, round(similarity(${SQL_NORM("name")}, $1)::numeric * 100) as score from organizations
                                    where ${SQL_NORM("name")} % $1 and not is_own_entity order by similarity(${SQL_NORM("name")}, $1) desc limit 1`, [normalizeName(name)]);
        if (near) {
          landed.organizations.set(sid, null); byRow.organizations.set(row.index, null); plan.organizations.skipped++;
          await flag(key("organizations", `${sid}:ambiguous`), `Import: is "${name}" the same as ${near.name}?`, "duplicate_candidate",
            `"${name}" from ${m.source} is ${near.score}% similar to ${near.name} and has no EIN or domain to tell them apart. Add its EIN or merge it by hand, then rerun the import.`,
            near.id, row);
          return;
        }
        const type = val(os, "type", row) ?? "nonprofit";
        if (!isOption("organizations.type", type)) throw new UnknownValue("type", type);
        const o = await one<{ id: string }>(c,
          `insert into organizations (name, legal_name, type, website, domains, city, state_or_region, country, mission, external_key)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
          [name, val(os, "legal_name", row) ?? name, type, website ?? null, domain ? [domain] : [], val(os, "city", row) ?? null,
           val(os, "state_or_region", row) ?? null, val(os, "country", row) ?? m.defaults?.country ?? null, val(os, "mission", row) ?? null, key("organizations", sid)]);
        if (ein) await c.query("insert into identifiers (organization_id, scheme, value, is_primary) values ($1, 'US-EIN', $2, true)", [o!.id, ein]);
        landed.organizations.set(sid, o!.id); byRow.organizations.set(row.index, o!.id); plan.organizations.created++; plan.created.push(`organization ${name}`);
      });
    }

    // ---------- contacts ----------
    const cs = m.contacts;
    for (const row of await rowsFor(cs)) {
      if (!cs || (cs.when && !row.values[cs.when])) continue;
      const sid = sourceId(cs, row);
      const orgId = linked(cs, "organization", row, landed.organizations, byRow.organizations);
      if (orgId === null) { plan.contacts.skipped++; landed.contacts.set(sid, null); byRow.contacts.set(row.index, null); continue; }
      await guarded("contact", row, key("contacts", `${sid}:error`), async () => {
        // One name column, or first and last name columns, as Salesforce and most CRMs export them.
        const name = val(cs, "name", row) ?? ([val(cs, "first_name", row), val(cs, "last_name", row)].filter(Boolean).join(" ") || undefined);
        const email = val(cs, "email", row)?.toLowerCase();
        if (!name) return;
        const match = await one(c, `
          select id from contacts where external_key = $1
          union all select id from contacts where $2::text is not null and (lower(email) = $2 or $2 = any (select lower(x) from unnest(other_emails) x))
          union all select c.id from contacts c join roles r on r.contact_id = c.id where $3::uuid is not null and r.organization_id = $3 and lower(c.name) = lower($4)
          limit 1`, [key("contacts", sid), email ?? null, orgId ?? null, name]);
        let id = match?.id as string | undefined;
        if (id) plan.contacts.matched++;
        else {
          const [split1, ...splitRest] = String(name).split(" ");
          const first = val(cs, "first_name", row) ?? split1, last = val(cs, "last_name", row) ? [val(cs, "last_name", row)] : splitRest;
          id = (await one<{ id: string }>(c,
            `insert into contacts (name, first_name, last_name, email, phone, source, external_key) values ($1, $2, $3, $4, $5, 'import', $6) returning id`,
            [name, first, last.join(" ") || null, email ?? null, val(cs, "phone", row) ?? null, key("contacts", sid)]))!.id;
          plan.contacts.created++; plan.created.push(`contact ${name}`);
        }
        if (orgId && !(await one(c, "select 1 from roles where contact_id = $1 and organization_id = $2", [id, orgId])))
          await c.query("insert into roles (contact_id, organization_id, role, title, is_primary) values ($1, $2, 'employee', $3, true)", [id, orgId, val(cs, "title", row) ?? null]);
        landed.contacts.set(sid, id); byRow.contacts.set(row.index, id);
      }, { organizationId: orgId });
    }

    // ---------- engagements ----------
    const es = m.engagements;
    for (const row of await rowsFor(es)) {
      if (!es || (es.when && !row.values[es.when])) continue;
      const sid = sourceId(es, row);
      const orgId = linked(es, "organization", row, landed.organizations, byRow.organizations);
      if (orgId === null) { plan.engagements.skipped++; landed.engagements.set(sid, null); byRow.engagements.set(row.index, null); continue; }
      const ok = await guarded("grant", row, key("engagements", `${sid}:error`), async () => {
        const existing = await one(c, "select id from engagements where external_key = $1", [key("engagements", sid)]);
        if (existing) { landed.engagements.set(sid, existing.id); byRow.engagements.set(row.index, existing.id); plan.engagements.matched++; return; }
        if (!orgId) throw new Error("The grant's organization was not found in this import");
        const stage = val(es, "stage", row) ?? "idea";
        if (!isOption("engagements.stage", stage)) throw new UnknownValue("stage", stage);
        const progName = val(es, "program", row) ?? m.defaults?.program;
        const programId = progName ? strategic_areas.get(String(progName).toLowerCase()) : undefined;
        if (!programId) throw new Error(`No program named "${progName ?? ""}". Map it to an existing program or set defaults.program.`);
        for (const [f, list] of [["grant_type", "engagements.grant_type"], ["source", "engagements.source"], ["close_reason", "engagements.close_reason"]] as const)
          if (!isOption(list, val(es, f, row))) throw new UnknownValue(f, val(es, f, row));
        const start = val(es, "start_date", row) ?? null, end = val(es, "end_date", row) ?? null;
        const e = await one<{ id: string; grant_code: string }>(c,
          `insert into engagements (project_title, purpose, stage, organization_id, strategic_area_id, grant_type, source, close_reason, currency, start_date, end_date, external_key)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning id, grant_code`,
          [val(es, "project_title", row) ?? null, val(es, "purpose", row) ?? null, stage, orgId, programId, val(es, "grant_type", row) ?? null,
           val(es, "source", row) ?? null, val(es, "close_reason", row) ?? null, val(es, "currency", row) ?? null, start, end, key("engagements", sid)]);
        const requested = val(es, "requested_amount", row), awarded = val(es, "awarded_amount", row);
        const anchor = (await one(c, "select anchor from option where list = 'engagements.stage' and value = $1", [stage]))?.anchor;
        if (requested !== undefined || awarded !== undefined)
          await c.query(`insert into budget_lines (engagement_id, category, requested_amount, approved_amount, period_start_date, period_end_date) values ($1, $2, $3, $4, $5, $6)`,
            [e!.id, m.defaults?.budgetCategory ?? "general_operating", requested ?? awarded, ACTIVE_ANCHORS.has(anchor) ? awarded ?? requested ?? null : null, start, end]);
        const approved = val(es, "approved_date", row) ?? (ACTIVE_ANCHORS.has(anchor) ? start : undefined);
        if (approved && ACTIVE_ANCHORS.has(anchor))
          await c.query(`insert into reviews (name, engagement_id, type, step, outcome, completed_date, recommended_amount, summary)
                         values ('Approval (imported)', $1, 'approval', 'executive', 'approved', $2, $3, $4)`,
            [e!.id, approved, awarded ?? requested ?? null, `Approved before import from ${m.source}.`]);
        const contactId = linked(es, "contact", row, landed.contacts, byRow.contacts);
        if (contactId) await c.query("insert into roles (contact_id, engagement_id, role, is_primary) values ($1, $2, $3, true)", [contactId, e!.id, m.contacts?.role ?? "primary_contact"]);
        // History: the stage was entered on the source's stage date when it has one, else on the grant's own dates.
        const stageDate = val(es, "stage_date", row) ?? (anchor === "complete" || anchor === "declined" ? end : ACTIVE_ANCHORS.has(anchor) ? start : null);
        await backdate("engagements", e!.id, stageDate);
        landed.engagements.set(sid, e!.id); byRow.engagements.set(row.index, e!.id); plan.engagements.created++;
        plan.created.push(`grant ${e!.grant_code} ${val(es, "project_title", row) ?? ""}`.trim());
      }, { organizationId: orgId });
      if (!ok) { plan.engagements.skipped++; landed.engagements.set(sid, null); byRow.engagements.set(row.index, null); }
    }

    // ---------- disbursements ----------
    for (const ds of m.disbursements ?? []) {
      for (const row of await rowsFor(ds)) {
        if (ds.when && !row.values[ds.when]) continue;
        const sid = `${sourceId(ds, row)}${m.reader.type === "csv" ? `:${ds.when ?? "pay"}` : ""}`;
        const engId = linked(ds, "engagement", row, landed.engagements, byRow.engagements);
        if (!engId) { plan.disbursements.skipped++; continue; }
        const ok = await guarded("payment", row, key("disbursements", `${sid}:error`), async () => {
          if (await one(c, "select 1 from disbursements where external_reference = $1", [key("disbursements", sid)])) { plan.disbursements.matched++; return; }
          const amount = val(ds, "amount", row);
          if (amount === undefined) return;
          const status = val(ds, "status", row) ?? (val(ds, "paid_date", row) ? "paid" : "planned"), type = val(ds, "type", row) ?? "cash";
          if (!isOption("disbursements.status", status)) throw new UnknownValue("status", status);
          if (!isOption("disbursements.type", type)) throw new UnknownValue("type", type);
          await c.query(`insert into disbursements (name, engagement_id, type, status, amount, scheduled_date, paid_date, payer_id, external_reference)
                         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [val(ds, "name", row) ?? `Imported payment ${sid}`, engId, type, status, amount, val(ds, "scheduled_date", row) ?? val(ds, "paid_date", row) ?? null,
             val(ds, "paid_date", row) ?? null, payer, key("disbursements", sid)]);
          plan.disbursements.created++;
        });
        if (!ok) plan.disbursements.skipped++;
      }
    }

    // ---------- reports ----------
    for (const rs of m.reports ?? []) {
      for (const row of await rowsFor(rs)) {
        if (rs.when && !row.values[rs.when]) continue;
        const sid = sourceId(rs, row);
        const engId = linked(rs, "engagement", row, landed.engagements, byRow.engagements);
        if (!engId) { plan.reports.skipped++; continue; }
        const ok = await guarded("report", row, key("reports", `${sid}:error`), async () => {
          if (await one(c, "select 1 from reports where external_key = $1", [key("reports", sid)])) { plan.reports.matched++; return; }
          const status = val(rs, "status", row) ?? "upcoming", type = val(rs, "type", row) ?? "annual";
          if (!isOption("reports.status", status)) throw new UnknownValue("status", status);
          if (!isOption("reports.type", type)) throw new UnknownValue("type", type);
          const due = val(rs, "due_date", row);
          if (!due) throw new Error("A report needs a due date");
          const r = await one<{ id: string }>(c,
            `insert into reports (name, engagement_id, type, status, period_start_date, period_end_date, due_date, external_key)
             values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
            [val(rs, "name", row) ?? `Imported report ${sid}`, engId, type, status, val(rs, "period_start_date", row) ?? null, val(rs, "period_end_date", row) ?? null,
             due, key("reports", sid)]);
          // History: acceptance is read from the audit log, so date it from the source.
          if (status === "accepted") {
            const accepted = val(rs, "accepted_date", row) ?? new Date(new Date(due).getTime() - 3 * 86_400_000).toISOString().slice(0, 10);
            await backdate("reports", r!.id, accepted);
          }
          plan.reports.created++;
        });
        if (!ok) plan.reports.skipped++;
      }
    }

    // A grant imported as complete can't still owe money. The app checks this when a person closes a grant; an import
    // brings closed grants in as they were, so a mismatch becomes a Finding for a person instead of passing silently.
    const imported = [...landed.engagements.values()].filter(Boolean) as string[];
    if (imported.length) {
      const open = await all<{ id: string; grant_code: string; organization_id: string | null; unpaid: number }>(c,
        `select e.id, e.grant_code, e.organization_id, count(d.id)::int as unpaid from engagements e
         join option o on o.list = 'engagements.stage' and o.value = e.stage and o.anchor = 'complete'
         join disbursements d on d.engagement_id = e.id and d.status not in ('paid', 'canceled', 'voided', 'returned', 'failed')
         where e.id = any($1::uuid[]) group by e.id`, [imported]);
      for (const g of open)
        await flag(key("engagements", `${g.id}:unpaid`), `Imported grant ${g.grant_code} is complete but has unpaid payments`, "import_problem",
          `${g.unpaid} payment(s) on ${g.grant_code} are not paid, but the grant came in as complete. Mark them paid or cancelled, or reopen the grant.`,
          g.organization_id, { id: g.grant_code, index: -1, values: {} });
    }

    await c.query(apply ? "commit" : "rollback");
  } catch (e) {
    await c.query("rollback");
    throw e;
  }
  return plan;
}

class UnknownValue extends Error {
  field: string; value: string;
  constructor(field: string, value: unknown) { super(`Unknown ${field} "${value}"`); this.field = field; this.value = String(value); }
}
