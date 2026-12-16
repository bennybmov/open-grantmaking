// Giving a person sign-in access. Their User starts as invited, with no provider or subject: the first time they sign in
// with Google, Microsoft or Okta under this email, the sign-in links them and makes them active. On a local instance they
// appear on the sign-in list straight away.
import type pg from "pg";

export async function giveAccess(c: pg.PoolClient, contactId: string, role: string, scope: string | null) {
  const p = (await c.query("select name, email from contacts where id = $1", [contactId])).rows[0];
  if (!p) throw new Error("No such person");
  if (!p.email) throw new Error(`${p.name} needs an email before they can sign in`);
  let user = (await c.query("select id, status from users where contact_id = $1 and kind = 'person' order by created_at limit 1", [contactId])).rows[0];
  if (!user) user = (await c.query("insert into users (name, contact_id, kind, status) values ($1, $2, 'person', 'invited') returning id, status", [p.name, contactId])).rows[0];
  else if (["suspended", "deactivated"].includes(user.status)) await c.query("update users set status = 'invited' where id = $1", [user.id]);
  const [kind, sid] = (scope ?? "").split(":");
  await c.query(`insert into user_access_roles (user_id, access_role, strategic_area_id, application_program_id, engagement_id, start_date)
                 values ($1, $2, $3, $4, $5, current_date)`,
    [user.id, role, kind === "a" ? sid : null, kind === "p" ? sid : null, kind === "e" ? sid : null]);
}
