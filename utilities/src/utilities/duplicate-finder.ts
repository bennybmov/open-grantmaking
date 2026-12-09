// Duplicate Finder: likely duplicate organizations (shared domain, near-identical name) and people (shared email,
// same name at the same organization). Each pair becomes a pending Finding on the record to keep; accepting it merges
// the other into it with every link and the history kept (merge_records in the database).
import { type Actor, type Db, all, asActor } from "../lib/db.ts";
import { record } from "../lib/findings.ts";

const NORM = `trim(regexp_replace(regexp_replace(lower(%s), '[^a-z0-9 ]', ' ', 'g'), '\\m(inc|llc|ltd|the|of|and|co|corp|corporation)\\M', '', 'g'))`;

export async function scan(c: Db, svc: Actor) {
  await c.query("select set_limit(0.55)");
  const orgs = await all(c, `
    with o as (select id, name, domains, created_at, ${NORM.replace("%s", "name")} as norm,
                      (select count(*) from engagements e where e.organization_id = organizations.id) as links
               from organizations where not is_own_entity)
    select a.id as keep_id, a.name as keep_name, b.id as drop_id, b.name as drop_name,
           round(similarity(a.norm, b.norm)::numeric * 100) as score, (a.domains && b.domains) as same_domain
    from o a join o b on a.id <> b.id
      and (a.links > b.links or (a.links = b.links and (a.created_at, a.id) < (b.created_at, b.id)))
      and ((a.domains && b.domains) or (a.norm % b.norm and similarity(a.norm, b.norm) >= 0.75))`);
  const people = await all(c, `
    select a.id as keep_id, a.name as keep_name, b.id as drop_id, b.name as drop_name, 100 as score
    from contacts a join contacts b on a.id < b.id
    where (lower(a.email) = any (select lower(x) from unnest(b.other_emails) x)) or (lower(b.email) = any (select lower(x) from unnest(a.other_emails) x))
       or (lower(a.name) = lower(b.name) and exists (select 1 from roles ra join roles rb on ra.organization_id = rb.organization_id
                                                      where ra.contact_id = a.id and rb.contact_id = b.id))`);
  await asActor(c, svc, async () => {
    for (const p of orgs) await record(c, { key: `dup:organizations:${p.keep_id}:${p.drop_id}`, name: `Possible duplicate: ${p.drop_name}`, source: "duplicate_check",
      kind: "duplicate_candidate", organizationId: p.keep_id, confidence: p.same_domain ? Math.max(90, Number(p.score)) : Number(p.score),
      summary: `${p.drop_name} looks like ${p.keep_name}${p.same_domain ? " (same domain)" : ""}. Accepting merges it into ${p.keep_name}.`,
      changes: { _merge_from: p.drop_id } });
    for (const p of people) await record(c, { key: `dup:contacts:${p.keep_id}:${p.drop_id}`, name: `Possible duplicate: ${p.drop_name}`, source: "duplicate_check",
      kind: "duplicate_candidate", contactId: p.keep_id, confidence: p.score, summary: `${p.drop_name} looks like ${p.keep_name}. Accepting merges them.`,
      changes: { _merge_from: p.drop_id } });
  });
  return { organizations: orgs.map((p) => `${p.drop_name} → ${p.keep_name} (${p.score}%${p.same_domain ? ", same domain" : ""})`),
           people: people.map((p) => `${p.drop_name} → ${p.keep_name}`) };
}
