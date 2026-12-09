// Findings: the review queue and evidence trail. Utilities record what they found here and propose changes;
// a person accepts or dismisses. Accepting applies the changes with that person as the actor in the audit log.
//
// Proposed changes are a JSON object:
//   plain keys            columns on the finding's organization or contact, such as {"irs_ntee_code": "E32"}
//   "_identifiers"        [{scheme, value}] to add to the organization or contact
//   "_classifications"    [{scheme, code, is_primary}] to add to the organization
//   "_create_contact"     {name, email, organization_id?} for an unknown email sender
//   "_merge_from"         the id of a duplicate to merge into the finding's organization or contact
//   "_create_user"        {name, email, provider, subject, contact_id?} for a new staff sign-in: an invited User with no access roles
//   "_create_organization" {name, website?, domains?} for an organization someone named: created, and made the recipient of the
//                          finding's Idea-stage engagement when that engagement's recipient is so far only the person
import { type Actor, type Db, all, asActor, editableColumns, one } from "./db.ts";

export type FindingInput = {
  key: string; name: string; source: string; kind: string; status?: string;
  organizationId?: string | null; contactId?: string | null; engagementId?: string | null;
  fetched?: string; confidence?: number | null; summary?: string | null; changes?: Record<string, unknown> | null; payload?: unknown;
};

// Upsert by key. A finding a person already accepted or dismissed is never reopened.
export async function record(c: Db, f: FindingInput): Promise<string> {
  const changes = f.changes && Object.keys(f.changes).length ? f.changes : null;
  const status = f.status ?? (changes ? "pending" : "informational");
  const r = await one<{ id: string }>(c,
    `insert into findings (name, source, kind, status, organization_id, contact_id, engagement_id, fetched_date, match_confidence, summary, proposed_changes, payload, external_key)
     values ($1, $2, $3, $4, $5, $6, $7, coalesce($8::date, current_date), $9, $10, $11, $12, $13)
     on conflict (external_key) where external_key is not null do update set
       name = excluded.name, status = excluded.status, fetched_date = excluded.fetched_date, match_confidence = excluded.match_confidence,
       summary = excluded.summary, proposed_changes = excluded.proposed_changes, payload = excluded.payload
       where findings.status in ('pending', 'informational')
     returning id`,
    [f.name, f.source, f.kind, status, f.organizationId ?? null, f.contactId ?? null, f.engagementId ?? null, f.fetched ?? null,
     f.confidence ?? null, f.summary ?? null, changes ? JSON.stringify(changes) : null, f.payload ? JSON.stringify(f.payload) : null, `finding:${f.key}`]);
  if (r) return r.id;
  return (await one<{ id: string }>(c, "select id from findings where external_key = $1", [`finding:${f.key}`]))!.id;
}

export async function list(c: Db, status = "pending") {
  return all(c,
    `select f.id, label('findings.kind', f.kind) as kind, label('findings.source', f.source) as source, f.name, f.fetched_date, f.match_confidence,
            coalesce(o.name, ct.name) as about, f.proposed_changes
     from findings f left join organizations o on o.id = f.organization_id left join contacts ct on ct.id = f.contact_id
     where f.status = $1 order by f.fetched_date desc, f.name`, [status]);
}

export async function accept(c: Db, who: Actor, findingId: string, onlyFields?: string[]) {
  return asActor(c, who, async () => {
    const f = await one(c, "select * from findings where id = $1 for update", [findingId]);
    if (!f) throw new Error("No such finding");
    if (f.status !== "pending") throw new Error(`Finding is ${f.status}, not pending`);
    const changes: Record<string, any> = f.proposed_changes ?? {};
    const table = f.organization_id ? "organizations" : f.contact_id ? "contacts" : null;
    const target = f.organization_id ?? f.contact_id;
    const applied: string[] = [];
    const want = (k: string) => !onlyFields || onlyFields.includes(k);

    if (table && target) {
      const cols = await editableColumns(c, table);
      const sets = Object.entries(changes).filter(([k]) => !k.startsWith("_") && cols.has(k) && want(k));
      if (sets.length) {
        await c.query(`update ${table} set ${sets.map(([k], i) => `${k} = $${i + 2}`).join(", ")} where id = $1`, [target, ...sets.map(([, v]) => v)]);
        applied.push(...sets.map(([k]) => k));
      }
      for (const idf of (want("_identifiers") ? changes._identifiers ?? [] : [])) {
        await c.query(`insert into identifiers (${table === "organizations" ? "organization_id" : "contact_id"}, scheme, value, is_primary, verified_date)
                       values ($1, $2, $3, true, current_date) on conflict (scheme, value) do nothing`, [target, idf.scheme, idf.value]);
        applied.push(`identifier ${idf.scheme}`);
      }
      for (const cl of (want("_classifications") && table === "organizations" ? changes._classifications ?? [] : [])) {
        await c.query(`insert into classifications (organization_id, scheme, code, is_primary, source) values ($1, $2, $3, $4, 'finding')
                       on conflict do nothing`, [target, cl.scheme, cl.code, !!cl.is_primary]);
        applied.push(`${cl.scheme} ${cl.code}`);
      }
      if (want("_merge_from") && changes._merge_from) {
        await c.query("select merge_records($1, $2, $3)", [table, target, changes._merge_from]);
        applied.push("merged duplicate");
      }
    }
    if (want("_create_contact") && changes._create_contact) {
      const n = changes._create_contact;
      const ct = await one<{ id: string }>(c, "insert into contacts (name, email, source) values ($1, $2, 'email_capture') returning id", [n.name, n.email]);
      if (n.organization_id) await c.query("insert into roles (contact_id, organization_id, role) values ($1, $2, 'employee')", [ct!.id, n.organization_id]);
      await c.query("update findings set contact_id = $2 where id = $1", [findingId, ct!.id]);
      applied.push("created contact");
    }
    if (want("_create_user") && changes._create_user) {
      const p = changes._create_user;
      let contactId = p.contact_id ?? f.contact_id ?? (await one(c, "select id from contacts where lower(email) = lower($1)", [p.email]))?.id;
      if (!contactId) {
        const [first, ...rest] = String(p.name).split(" ");
        contactId = (await one<{ id: string }>(c, "insert into contacts (name, first_name, last_name, email, source) values ($1, $2, $3, $4, 'identity_provider') returning id",
          [p.name, first, rest.join(" "), p.email]))!.id;
      }
      await c.query("insert into users (name, contact_id, kind, identity_provider, sign_in_subject, status) values ($1, $2, 'person', $3, $4, 'invited')",
        [p.name, contactId, p.provider, p.subject]);
      await c.query("update findings set contact_id = $2 where id = $1", [findingId, contactId]);
      applied.push("created user (invited, no access roles)");
    }
    if (want("_create_organization") && changes._create_organization) {
      const n = changes._create_organization;
      const o = await one<{ id: string }>(c, "insert into organizations (name, legal_name, website, domains) values ($1, $1, $2, $3) returning id",
        [n.name, n.website ?? null, n.domains ?? []]);
      if (f.contact_id) await c.query("insert into roles (contact_id, organization_id, role, is_primary) values ($1, $2, 'employee', true)", [f.contact_id, o!.id]);
      if (f.engagement_id) await c.query(
        "update engagements set organization_id = $2, recipient_contact_id = null where id = $1 and stage = 'idea' and organization_id is null",
        [f.engagement_id, o!.id]);
      await c.query("update findings set organization_id = $2 where id = $1", [findingId, o!.id]);
      applied.push("created organization");
    }
    const total = Object.keys(changes).length;
    const status = onlyFields && applied.length < total ? "partially_accepted" : "accepted";
    await c.query(
      `update findings set status = $2, reviewed_date = current_date,
         reviewed_by_id = (select contact_id from users where id = nullif(current_setting('app.user_id', true), '')::uuid) where id = $1`,
      [findingId, status]);
    return { status, applied };
  });
}

export async function dismiss(c: Db, who: Actor, findingId: string) {
  return asActor(c, who, async () => {
    await c.query(
      `update findings set status = 'dismissed', reviewed_date = current_date,
         reviewed_by_id = (select contact_id from users where id = nullif(current_setting('app.user_id', true), '')::uuid)
       where id = $1 and status = 'pending'`, [findingId]);
  });
}
