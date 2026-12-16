// One person: who they are, their roles at organizations and on grants, how they connect to others, their sign-in, and activity.
import { notFound } from "next/navigation";
import { A, Notice, PageHead, Section, Submit, Summary, Table, Tag } from "@/components/ui";
import { row, rows } from "@/lib/db";
import { day, tone } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { lists, words } from "@/lib/words";
import { text, write } from "../../admin/_lib/act";
import { Timeline } from "../../admin/_lib/timeline";
import { giveAccess } from "../../admin/_lib/access";

export default async function Person({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("staff");
  const { id } = await params, sp = await searchParams, f = s.funder, w = await words(f);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const p = await row(f, `select c.*, cs.relationship, cs.title, cs.employer, cs.is_staff, label('contacts.source', c.source) as source_label
                          from contacts c join contact_summary cs on cs.id = c.id where c.id = $1`, [id]);
  if (!p) notFound();
  const path = `/staff/people/${id}`;
  const [roles, rels, access, finds, orgs, engs, l] = await Promise.all([
    rows(f, `select label('roles.role', r.role) as role, r.title, r.start_date, r.end_date, r.notes, o.id as org_id, o.name as org, e.grant_code, e.project_title
             from roles r left join organizations o on o.id = r.organization_id left join engagements e on e.id = r.engagement_id
             where r.contact_id = $1 order by r.end_date nulls first, r.start_date desc nulls last`, [id]),
    rows(f, `select label('contact_relationships.relationship', x.relationship) as rel, c2.id, c2.name, 'out' as dir from contact_relationships x join contacts c2 on c2.id = x.to_contact_id where x.from_contact_id = $1
             union all select label('contact_relationships.relationship', x.relationship), c2.id, c2.name, 'in' from contact_relationships x join contacts c2 on c2.id = x.from_contact_id where x.to_contact_id = $1`, [id]),
    rows(f, `select ua.status, ua.access_role_label, ua.limited_to_strategic_area, ua.limited_to_application_program, ua.limited_to_grant, u.last_sign_in_date, label('users.identity_provider', u.identity_provider) as provider
             from users u left join user_access ua on ua.user_id = u.id where u.contact_id = $1`, [id]),
    rows(f, `select name, label('findings.kind', kind) as kind, status, fetched_date from findings where contact_id = $1 order by fetched_date desc limit 10`, [id]),
    rows(f, "select id, name from organizations order by name"),
    rows(f, "select id, grant_code, project_title from engagements order by grant_code desc"),
    lists(f, "roles.role", "activities.type"),
  ]);

  async function logActivity(form: FormData) {
    "use server";
    const me = await requireSurface("staff");
    const due = text(form, "kind") === "task";
    await write(path, due ? "Task added." : "Activity logged.", async (c) => {
      const a = await c.query(
        `insert into activities (name, type, activity_date, due_date, status, assigned_to_id, summary, source) values ($1, $2, $3, $4, $5, $6, $7, 'manual') returning id`,
        [text(form, "name"), due ? "task" : text(form, "type"), due ? null : (text(form, "date") ?? new Date().toISOString().slice(0, 10)),
         due ? (text(form, "date") ?? new Date().toISOString().slice(0, 10)) : null, due ? "to_do" : null, due ? me.user.contactId : null, text(form, "summary")]);
      await c.query("insert into activity_links (activity_id, contact_id, party_role) values ($1, $2, $3)", [a.rows[0].id, id, due ? "about" : "attendee"]);
      if (!due && me.user.contactId) await c.query("insert into activity_links (activity_id, contact_id, party_role) values ($1, $2, 'attendee')", [a.rows[0].id, me.user.contactId]);
    });
  }
  async function grantAccess(form: FormData) {
    "use server";
    const me = await requireSurface("staff");
    if (!me.user.roles.includes("admin")) notFound();
    await write(path, "Access given. They sign in with their email.", (c) => giveAccess(c, id, String(text(form, "access")), text(form, "scope")));
  }
  async function addRole(form: FormData) {
    "use server";
    const target = String(form.get("target") ?? "");
    const [kind, tid] = target.split(":");
    await write(path, "Role added.", (c) => c.query(
      `insert into roles (contact_id, organization_id, engagement_id, role, title, start_date) values ($1, $2, $3, $4, $5, current_date)`,
      [id, kind === "o" ? tid : null, kind === "e" ? tid : null, text(form, "role"), text(form, "title")]));
  }

  const user = access[0];
  const isAdmin = s.user.roles.includes("admin");
  const [accessRoles, areas, programs] = isAdmin ? await Promise.all([
    rows(f, "select key, label from access_role where key <> 'service' order by label"),
    rows(f, "select id, name from strategic_areas order by name"),
    rows(f, "select id, name from application_programs order by name"),
  ]) : [[], [], []];
  return (
    <>
      <PageHead title={p.name} caption={[p.title, p.employer].filter(Boolean).join(", ") || undefined} />
      <Notice sp={sp} />
      <div className="grid2">
        <Summary items={[
          ["Relationship", <Tag key="r" label={p.relationship} tone={p.relationship === "Grantee" ? "green" : p.relationship === "Staff" ? "blue" : "grey"} />],
          ["Email", p.email], ["Other emails", (p.other_emails ?? []).join(", ")], ["Phone", p.phone],
          ["LinkedIn", p.linkedin ? <a className="govuk-link" href={p.linkedin}>{p.linkedin}</a> : null],
          ["Personas", (p.personas ?? []).join(", ")], ["Source", p.source_label], ["Bio", p.bio],
        ]} />
        <div>
          <h2 className="govuk-heading-s">Sign-in</h2>
          {user ? (
            <Summary items={[["Status", <Tag key="s" label={user.status} tone={user.status === "Active" ? "green" : "grey"} />], ["Signs in with", user.provider],
              ["Last sign-in", day(user.last_sign_in_date)],
              ["Access", access.filter((a) => a.access_role_label).map((a) => [a.access_role_label, a.limited_to_grant ?? a.limited_to_application_program ?? a.limited_to_strategic_area].filter(Boolean).join(": ")).join("; ") || "No access roles"]]} />
          ) : <p className="govuk-body muted">No sign-in.</p>}
          {isAdmin && (
            <form action={grantAccess}>
              <div className="inline-form">
                <div className="govuk-form-group"><label className="govuk-label" htmlFor="access">Give access as</label>
                  <select className="govuk-select" id="access" name="access">{accessRoles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select></div>
                <div className="govuk-form-group"><label className="govuk-label" htmlFor="scope">Limited to</label>
                  <select className="govuk-select" id="scope" name="scope" defaultValue="">
                    <option value="">Everything</option>
                    <optgroup label={w.strategic_area.many}>{areas.map((a) => <option key={a.id} value={`a:${a.id}`}>{a.name}</option>)}</optgroup>
                    <optgroup label={w.application_program.many}>{programs.map((a) => <option key={a.id} value={`p:${a.id}`}>{a.name}</option>)}</optgroup>
                    <optgroup label={w.engagement.many}>{engs.map((e) => <option key={e.id} value={`e:${e.id}`}>{`${e.grant_code} ${e.project_title}`}</option>)}</optgroup>
                  </select></div>
              </div>
              <Submit secondary>Give access</Submit>
            </form>
          )}
        </div>
      </div>

      <Section title="Roles">
        <Table head={["Role", "At", "Title", "From", "To"]} empty="No roles."
          rows={roles.map((r) => [r.role, r.org_id ? <A key="o" href={`/staff/organizations/${r.org_id}`}>{r.org}</A> : <A key="e" href={`/staff/grants/${r.grant_code}`}>{`${r.grant_code} ${r.project_title}`}</A>,
            r.title ?? "", day(r.start_date), day(r.end_date)])} />
        <form action={addRole} className="inline-form">
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="role">Role</label>
            <select className="govuk-select" id="role" name="role">{(l["roles.role"] ?? []).map(([v, lab]) => <option key={v} value={v}>{lab}</option>)}</select></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="target">At</label>
            <select className="govuk-select" id="target" name="target">
              <optgroup label={w.organization.many}>{orgs.map((o) => <option key={o.id} value={`o:${o.id}`}>{o.name}</option>)}</optgroup>
              <optgroup label={w.engagement.many}>{engs.map((e) => <option key={e.id} value={`e:${e.id}`}>{`${e.grant_code} ${e.project_title}`}</option>)}</optgroup>
            </select></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="title">Title</label><input className="govuk-input govuk-input--width-10" id="title" name="title" /></div>
          <Submit secondary>Add role</Submit>
        </form>
      </Section>

      <div className="grid-even">
        <Section title="Relationships">
          <Table head={["Relationship", "Person"]} empty="None."
            rows={rels.map((r) => [r.dir === "out" ? r.rel : `${r.rel} (from)`, <A key="p" href={`/staff/people/${r.id}`}>{r.name}</A>])} />
        </Section>
        <Section title={w.finding.many}>
          <Table head={["Finding", "Kind", "Status"]} empty="Nothing found."
            rows={finds.map((x) => [x.name, x.kind, <Tag key="s" value={x.status} />])} />
        </Section>
      </div>

      <Section title="Activity">
        <form action={logActivity} className="inline-form" style={{ marginBottom: 16 }}>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="kind">Log</label>
            <select className="govuk-select" id="kind" name="kind"><option value="done">Something that happened</option><option value="task">A task to do</option></select></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="type">Type</label>
            <select className="govuk-select" id="type" name="type">{(l["activities.type"] ?? []).filter(([v]) => v !== "task" && v !== "docket").map(([v, lab]) => <option key={v} value={v}>{lab}</option>)}</select></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="aname">What</label><input className="govuk-input govuk-input--width-20" id="aname" name="name" required /></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="date">Date</label><input className="govuk-input govuk-input--width-10" type="date" id="date" name="date" /></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="summary">Notes</label><input className="govuk-input govuk-input--width-20" id="summary" name="summary" /></div>
          <Submit secondary>Save</Submit>
        </form>
        <Timeline funder={f} column="contact_id" id={id} />
      </Section>
    </>
  );
}
