// Sign-In: keeps Users in step with the funder's identity provider.
//  - A directory account that is suspended or deleted deactivates its User the same day. The Contact stays as history.
//  - A staff account with no User becomes a pending Finding proposing one. Access roles are never granted automatically.
//  - Only accounts on the funder's own domains are considered; reviewers and grantees sign in from elsewhere.
// resolveSignIn is what an app calls at login: it finds the User and never writes.
import { type Actor, type Db, all, asActor, one } from "../lib/db.ts";
import { accept, record } from "../lib/findings.ts";
import type { Connection } from "../ports/connection.ts";
import { directory } from "../ports/identity/index.ts";
import type { ProviderKey } from "../ports/identity/types.ts";

const domainOf = (email: string) => email.toLowerCase().split("@")[1] ?? "";

export async function sync(c: Db, svc: Actor, conn: Connection) {
  const dir = directory(conn);
  const accounts = await dir.list();
  const own = new Set((await all<{ d: string }>(c, "select lower(unnest(domains)) as d from organizations where is_own_entity")).map((r) => r.d));
  const summary = { provider: dir.provider, accounts: accounts.length, matched: 0, deactivated: [] as string[], proposed: [] as string[], skipped_outside_domains: 0 };
  const seen = new Set<string>();

  await asActor(c, svc, async () => {
    for (const a of accounts) {
      if (!own.has(domainOf(a.email))) { summary.skipped_outside_domains++; continue; }
      const subject = `${dir.provider}|${a.subject}`;
      const u = await one(c,
        `select u.id, u.name, u.status, u.sign_in_subject from users u left join contacts ct on ct.id = u.contact_id
         where u.kind = 'person' and (u.sign_in_subject = $1 or lower(ct.email) = lower($2))
         order by (u.sign_in_subject = $1) desc, (u.status in ('active', 'invited')) desc limit 1`, [subject, a.email]);
      if (u) {
        seen.add(u.id);
        summary.matched++;
        if (u.sign_in_subject !== subject)
          await c.query("update users set sign_in_subject = $2, identity_provider = $3 where id = $1", [u.id, subject, dir.provider]);
        if (!a.active && ["active", "invited", "suspended"].includes(u.status)) {
          await c.query("update users set status = 'deactivated' where id = $1", [u.id]);
          summary.deactivated.push(u.name);
        }
        continue;
      }
      if (!a.active) continue;
      const contact = await one<{ id: string; name: string }>(c, "select id, name from contacts where lower(email) = lower($1)", [a.email]);
      await record(c, {
        key: `signin:${subject}`, name: `New staff sign-in: ${a.name}`, source: "identity_provider", kind: "new_user", status: "pending", contactId: contact?.id ?? null,
        summary: `${a.email} is active in ${conn.provider} but has no User. Accepting creates the User with no access roles; an admin grants roles separately.`,
        changes: { _create_user: { name: a.name, email: a.email, provider: dir.provider, subject, contact_id: contact?.id ?? null } } });
      summary.proposed.push(a.name);
    }
    // Accounts that disappeared from the directory: deleted there, so deactivated here. Only users on the funder's own domains.
    const gone = await all<{ id: string; name: string; email: string }>(c,
      `select u.id, u.name, ct.email from users u join contacts ct on ct.id = u.contact_id
       where u.kind = 'person' and u.identity_provider = $1 and u.status in ('active', 'invited', 'suspended')`, [dir.provider]);
    for (const g of gone) {
      if (seen.has(g.id) || !own.has(domainOf(g.email ?? ""))) continue;
      await c.query("update users set status = 'deactivated' where id = $1", [g.id]);
      summary.deactivated.push(`${g.name} (no longer in the directory)`);
    }
  });
  return summary;
}

// A person accepts a sign-in finding: the User is created, invited, with no access roles.
// Accepting a new-staff sign-in finding goes through the one accept path in lib/findings.ts (_create_user).
export async function createUser(c: Db, person: Actor, findingId: string) {
  const r = await accept(c, person, findingId);
  const u = await one(c, "select u.id, u.status from users u join findings f on f.contact_id = u.contact_id where f.id = $1", [findingId]);
  return { ...r, userId: u?.id, status: u?.status, accessRoles: [] };
}

// At login: which User is this? Matches the provider's stable subject first, then the Contact's email. Never writes.
export async function resolveSignIn(c: Db, provider: ProviderKey | "email_link", subject: string | null, email: string | null) {
  const u = await one(c,
    `select u.id, u.name, u.status, u.contact_id, u.kind,
            coalesce((select array_agg(r.access_role order by r.access_role) from user_access_roles r
                      where r.user_id = u.id and (r.end_date is null or r.end_date >= current_date)), '{}') as access_roles
     from users u left join contacts ct on ct.id = u.contact_id
     where u.status in ('active', 'invited') and u.kind = 'person'
       and (u.sign_in_subject = $1 or ($2::text is not null and lower(ct.email) = lower($2) and (u.identity_provider = $3 or u.identity_provider is null)))
     order by (u.sign_in_subject = $1) desc limit 1`, [subject ? `${provider}|${subject}` : "", email, provider]);
  return u ? { userId: u.id, name: u.name, status: u.status, contactId: u.contact_id, accessRoles: u.access_roles as string[] } : null;
}
