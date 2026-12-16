// Add a person: staff, board, a grantee's contact, a reviewer or an advisor. Optionally where they work and, for admins,
// sign-in access with an access role.
import { redirect } from "next/navigation";
import { Notice, PageHead, Section, Submit } from "@/components/ui";
import { asUser, rows } from "@/lib/db";
import { requireSurface } from "@/lib/session";
import { lists, words } from "@/lib/words";
import { text } from "../../admin/_lib/act";
import { giveAccess } from "../../admin/_lib/access";

export default async function NewPerson({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("staff");
  const sp = await searchParams, f = s.funder, w = await words(f);
  const isAdmin = s.user.roles.includes("admin");
  const [orgs, roles, l] = await Promise.all([
    rows(f, "select id, name, is_own_entity from organizations order by is_own_entity desc, name"),
    rows(f, "select key, label from access_role where key <> 'service' order by label"),
    lists(f, "roles.role"),
  ]);

  async function add(form: FormData) {
    "use server";
    const me = await requireSurface("staff");
    let id = "", error = "";
    try {
      const name = text(form, "name");
      if (!name) throw new Error("A person needs a name");
      const email = text(form, "email")?.toLowerCase() ?? null;
      const access = text(form, "access");
      if (access && !me.user.roles.includes("admin")) throw new Error("Only an admin can give sign-in access");
      id = await asUser(me.funder, me.user, async (c) => {
        if (email && (await c.query("select 1 from contacts where lower(email) = $1", [email])).rowCount) throw new Error(`Someone with ${email} is already here`);
        const [first, ...rest] = name.split(" ");
        const cid = (await c.query("insert into contacts (name, first_name, last_name, email, phone, source) values ($1, $2, $3, $4, $5, 'manual') returning id",
          [name, first, rest.join(" ") || null, email, text(form, "phone")])).rows[0].id;
        const org = text(form, "org");
        if (org) await c.query("insert into roles (contact_id, organization_id, role, title, is_primary, start_date) values ($1, $2, $3, $4, true, current_date)",
          [cid, org, text(form, "role") ?? "employee", text(form, "title")]);
        if (access) await giveAccess(c, cid, access, null);
        return cid;
      });
    } catch (e) { error = e instanceof Error ? e.message : String(e); }
    redirect(id ? `/staff/people/${id}?done=Added.` : `/staff/people/new?error=${encodeURIComponent(error)}`);
  }

  return (
    <>
      <PageHead title={`Add ${w.contact.one.toLowerCase()}`} />
      <Notice sp={sp} />
      <Section title="Who">
        <form action={add}>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="name">Name</label><input className="govuk-input" id="name" name="name" required /></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="email">Email</label><input className="govuk-input" id="email" name="email" type="email" /></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="phone">Phone</label><input className="govuk-input govuk-input--width-20" id="phone" name="phone" /></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="org">Works at</label>
            <select className="govuk-select" id="org" name="org" defaultValue="">
              <option value="">Nowhere on record</option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.is_own_entity ? `${o.name} (us: staff or board)` : o.name}</option>)}
            </select></div>
          <div className="inline-form">
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="role">As</label>
              <select className="govuk-select" id="role" name="role" defaultValue="employee">{(l["roles.role"] ?? []).map(([v, lab]) => <option key={v} value={v}>{lab}</option>)}</select></div>
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="title">Title</label><input className="govuk-input govuk-input--width-20" id="title" name="title" /></div>
          </div>
          {isAdmin && (
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="access">Sign-in access</label>
              <div className="govuk-hint">They sign in with this email. Limit access to one area, open call or grant from their page afterwards.</div>
              <select className="govuk-select" id="access" name="access" defaultValue="">
                <option value="">None</option>
                {roles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
              </select></div>
          )}
          <Submit>Add</Submit>
        </form>
      </Section>
    </>
  );
}
