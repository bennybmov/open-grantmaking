// HR Sync: the HR system is the authority on who works at the funder.
//  - Each employee is matched to a Contact by HR employee ID, then email. A new hire becomes a new Contact:
//    the one place a utility creates people, and it creates only staff.
//  - Each has one Employee Role at the funder's own entity, with title and start and end dates. Staff status and title
//    are derived from that role, never stored on the Contact.
//  - Managers become Reports To relationships. Leavers have their role ended and their User deactivated.
import { type Actor, type Db, asActor, one } from "../lib/db.ts";
import type { HrSystem } from "../ports/hr/types.ts";

const today = () => new Date().toISOString().slice(0, 10);

export async function sync(c: Db, svc: Actor, hr: HrSystem) {
  const people = await hr.employees();
  const own = await one<{ id: string; name: string }>(c, "select id, name from organizations where is_own_entity order by created_at limit 1");
  if (!own) throw new Error("No organization is marked as the funder's own entity");
  const summary = { provider: hr.provider, employees: people.length, created: [] as string[], updated: 0, leavers: [] as string[], managers: 0 };
  const contactByEmail = new Map<string, string>();

  await asActor(c, svc, async () => {
    for (const e of people) {
      const name = `${e.firstName} ${e.lastName}`.trim();
      let contactId = (await one(c, "select contact_id from identifiers where scheme = 'HR-EMPLOYEE' and value = $1", [e.employeeId]))?.contact_id
        ?? (await one(c, "select id from contacts where lower(email) = lower($1)", [e.email]))?.id
        ?? (await one(c, "select id from contacts where lower($1) = any (select lower(x) from unnest(other_emails) x) limit 1", [e.email]))?.id;
      if (!contactId) {
        contactId = (await one<{ id: string }>(c,
          "insert into contacts (name, first_name, last_name, email, source) values ($1, $2, $3, $4, 'hr_system') returning id",
          [name, e.firstName, e.lastName, e.email]))!.id;
        summary.created.push(name);
      }
      contactByEmail.set(e.email.toLowerCase(), contactId);
      await c.query(`insert into identifiers (contact_id, scheme, value, is_primary, verified_date) values ($1, 'HR-EMPLOYEE', $2, true, current_date)
                     on conflict (scheme, value) do nothing`, [contactId, e.employeeId]);

      const notes = e.department ? `Department: ${e.department}` : null;
      const role = await one(c,
        `select id, title, start_date, end_date, notes from roles where contact_id = $1 and organization_id = $2 and role = 'employee'
         order by end_date nulls first, start_date desc nulls last limit 1`, [contactId, own.id]);
      if (!role) {
        await c.query(`insert into roles (contact_id, organization_id, role, title, is_primary, start_date, end_date, notes)
                       values ($1, $2, 'employee', $3, true, $4, $5, $6)`, [contactId, own.id, e.title, e.startDate, e.endDate, notes]);
      } else if (role.title !== e.title || (role.start_date ?? null) !== e.startDate || (role.end_date ?? null) !== e.endDate || (role.notes ?? null) !== notes) {
        await c.query("update roles set title = $2, start_date = coalesce($3, start_date), end_date = $4, notes = $5 where id = $1",
          [role.id, e.title, e.startDate, e.endDate, notes]);
        summary.updated++;
      }
      if (e.endDate && e.endDate <= today()) {
        const r = await c.query("update users set status = 'deactivated' where contact_id = $1 and status in ('active', 'invited', 'suspended')", [contactId]);
        summary.leavers.push(`${name}${r.rowCount ? " (access removed)" : ""}`);
      }
    }
    for (const e of people) {
      const from = contactByEmail.get(e.email.toLowerCase())!;
      const to = e.managerEmail ? contactByEmail.get(e.managerEmail.toLowerCase())
        ?? (await one(c, "select id from contacts where lower(email) = lower($1)", [e.managerEmail]))?.id : null;
      await c.query("delete from contact_relationships where from_contact_id = $1 and relationship = 'reports_to' and to_contact_id is distinct from $2", [from, to ?? null]);
      if (to && to !== from) {
        const r = await c.query(`insert into contact_relationships (from_contact_id, to_contact_id, relationship) values ($1, $2, 'reports_to') on conflict do nothing`, [from, to]);
        summary.managers += r.rowCount ?? 0;
      }
    }
  });
  return summary;
}
