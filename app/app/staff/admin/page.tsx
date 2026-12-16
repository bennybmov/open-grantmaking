// Admin: the funder's suit. Words, lists, fields, rules, messages, review processes, access, connections and settings,
// all as rows. Every change is written as the signed-in person and recorded in the audit log.
import Link from "next/link";
import { notFound } from "next/navigation";
import type pg from "pg";
import { Notice, PageHead, Section, SideLayout, SubNav, Submit, Table, Tag } from "@/components/ui";
import { rows } from "@/lib/db";
import { day } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { text, write } from "./_lib/act";

const TABS: [string, string][] = [["words", "Words"], ["lists", "Lists"], ["fields", "Custom fields"], ["transitions", "Stage rules"], ["messages", "Messages"],
  ["reviews", "Review processes"], ["access", "Access"], ["connections", "Connections"], ["settings", "Settings"], ["changes", "Recent changes"]];
const OBJECTS = ["organizations", "contacts", "engagements", "strategic_areas", "application_programs", "reviews", "reports", "disbursements", "agreements"];

// Configuration tables have no audit trigger, so each admin change records itself in the audit log.
async function audited(c: pg.PoolClient, table: string, action: string, row: unknown) {
  await c.query(`insert into audit_log (actor_user_id, actor, table_name, action, new_row)
                 values (nullif(current_setting('app.user_id', true), '')::uuid, current_setting('app.actor', true), $1, $2, $3)`, [table, action, JSON.stringify(row)]);
}

export default async function Admin({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("staff");
  if (!s.user.roles.includes("admin")) notFound();
  const sp = await searchParams, f = s.funder, tab = sp.tab ?? "words";
  const base = `/staff/admin?tab=${tab}`;

  // ---------- actions ----------
  async function saveWord(form: FormData) {
    "use server";
    const r = { key: text(form, "key"), singular: text(form, "singular"), plural: text(form, "plural") };
    await write(base, "Words saved.", async (c) => {
      await c.query("insert into word (key, singular, plural) values ($1, $2, $3) on conflict (key) do update set singular = excluded.singular, plural = excluded.plural", [r.key, r.singular, r.plural]);
      await audited(c, "word", "UPDATE", r);
    });
  }
  async function saveOption(form: FormData) {
    "use server";
    const r = { list: text(form, "list"), value: text(form, "value"), label: text(form, "label"), is_active: form.get("active") === "on" };
    await write(`${base}&list=${r.list}`, "List value saved.", async (c) => {
      await c.query("update option set label = $3, is_active = $4 where list = $1 and value = $2", [r.list, r.value, r.label, r.is_active]);
      await audited(c, "option", "UPDATE", r);
    });
  }
  async function addOption(form: FormData) {
    "use server";
    const list = text(form, "list"), lab = text(form, "label") ?? "";
    const r = { list, value: lab.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""), label: lab };
    await write(`${base}&list=${list}`, `Added "${lab}".`, async (c) => {
      await c.query("insert into option (list, value, label, sort_order) select $1, $2, $3, coalesce(max(sort_order), 0) + 1 from option where list = $1", [r.list, r.value, r.label]);
      await audited(c, "option", "INSERT", r);
    });
  }
  async function addField(form: FormData) {
    "use server";
    const lab = text(form, "label") ?? "";
    const r = { table_name: text(form, "table"), key: lab.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""), label: lab, type: text(form, "type"),
      choices: (text(form, "choices") ?? "").split(",").map((x) => x.trim()).filter(Boolean), help: text(form, "help") };
    await write(base, `Field "${lab}" added.`, async (c) => {
      await c.query("insert into field_definition (table_name, key, label, type, choices, help) values ($1, $2, $3, $4, $5, $6)",
        [r.table_name, r.key, r.label, r.type, r.choices.length ? r.choices : null, r.help]);
      await audited(c, "field_definition", "INSERT", r);
    });
  }
  async function toggleField(form: FormData) {
    "use server";
    const r = { table_name: text(form, "table"), key: text(form, "key") };
    await write(base, "Field updated.", async (c) => {
      await c.query("update field_definition set is_active = not is_active where table_name = $1 and key = $2", [r.table_name, r.key]);
      await audited(c, "field_definition", "UPDATE", r);
    });
  }
  async function addTransition(form: FormData) {
    "use server";
    const split = (k: string) => (text(form, k) ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    const r = { list: "engagements.stage", from_value: text(form, "from"), to_value: text(form, "to"), checks: split("checks"), allowed_access_roles: split("roles") };
    await write(base, "Stage rule added.", async (c) => {
      await c.query("insert into transition (list, from_value, to_value, checks, allowed_access_roles) values ($1, $2, $3, $4, $5)",
        [r.list, r.from_value, r.to_value, r.checks, r.allowed_access_roles]);
      await audited(c, "transition", "INSERT", r);
    });
  }
  async function removeTransition(form: FormData) {
    "use server";
    const r = { from_value: text(form, "from"), to_value: text(form, "to") };
    await write(base, "Stage rule removed.", async (c) => {
      await c.query("delete from transition where list = 'engagements.stage' and from_value = $1 and to_value = $2", [r.from_value, r.to_value]);
      await audited(c, "transition", "DELETE", r);
    });
  }
  async function toggleTemplate(form: FormData) {
    "use server";
    const r = { key: text(form, "key") };
    await write(base, "Message template updated.", async (c) => {
      await c.query("update message_template set is_active = not is_active where key = $1", [r.key]);
      await audited(c, "message_template", "UPDATE", r);
    });
  }
  async function grantRole(form: FormData) {
    "use server";
    const [kind, sid] = String(form.get("scope") ?? "").split(":");
    await write(base, "Access granted.", (c) => c.query(
      `insert into user_access_roles (user_id, access_role, strategic_area_id, application_program_id, engagement_id, start_date) values ($1, $2, $3, $4, $5, current_date)`,
      [text(form, "user"), text(form, "role"), kind === "a" ? sid : null, kind === "p" ? sid : null, kind === "e" ? sid : null]));
  }
  async function endRole(form: FormData) {
    "use server";
    await write(base, "Access ended.", (c) => c.query("update user_access_roles set end_date = current_date - 1 where id = $1", [text(form, "id")]));
  }
  async function toggleConnection(form: FormData) {
    "use server";
    const r = { key: text(form, "key") };
    await write(base, "Connection updated.", async (c) => {
      await c.query("update connection set is_enabled = not is_enabled where key = $1", [r.key]);
      await audited(c, "connection", "UPDATE", r);
    });
  }
  async function saveSettings(form: FormData) {
    "use server";
    const r = { fiscal_year_start_month: Number(text(form, "month")), base_currency: text(form, "currency"), grant_code_prefix: text(form, "prefix") };
    await write(base, "Settings saved.", async (c) => {
      for (const [k, v] of Object.entries(r)) await c.query("update setting set value = $2 where key = $1", [k, JSON.stringify(v)]);
      await audited(c, "setting", "UPDATE", r);
    });
  }

  // ---------- content for the chosen tab ----------
  let body: React.ReactNode = null;
  if (tab === "words") {
    const ws = await rows(f, "select key, singular, plural from word order by key");
    const keys = ["organization", "contact", "engagement", "strategic_area", "application_program", "report", "disbursement", "finding"];
    const all = keys.map((k) => ws.find((x) => x.key === k) ?? { key: k, singular: "", plural: "" }).concat(ws.filter((x) => !keys.includes(x.key)));
    body = (
      <Table head={["Thing", "One", "Many", ""]} rows={all.map((x) => [
        x.key.replace(/_/g, " "),
        <input key="s" form={`w-${x.key}`} className="govuk-input govuk-input--width-10" name="singular" defaultValue={x.singular} placeholder="Default" required />,
        <input key="p" form={`w-${x.key}`} className="govuk-input govuk-input--width-10" name="plural" defaultValue={x.plural} placeholder="Default" required />,
        <form key="f" id={`w-${x.key}`} action={saveWord}><input type="hidden" name="key" value={x.key} /><Submit secondary>Save</Submit></form>])} />
    );
  } else if (tab === "lists") {
    const names = (await rows<{ list: string }>(f, "select distinct list from option order by list")).map((r) => r.list);
    const list = sp.list && names.includes(sp.list) ? sp.list : "engagements.stage";
    const values = await rows(f, "select value, label, is_active, anchor from option where list = $1 order by sort_order", [list]);
    body = (
      <>
        <form method="get" className="inline-form" style={{ marginBottom: 16 }}>
          <input type="hidden" name="tab" value="lists" />
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="list">List</label>
            <select className="govuk-select" id="list" name="list" defaultValue={list}>{names.map((n) => <option key={n}>{n}</option>)}</select></div>
          <Submit secondary>Show</Submit>
        </form>
        <Table head={["Code", "Label", "Active", "Anchor", ""]} rows={values.map((v) => [
          <code key="c">{v.value}</code>,
          <input key="l" form={`o-${v.value}`} className="govuk-input govuk-input--width-20" name="label" defaultValue={v.label} required />,
          <input key="a" form={`o-${v.value}`} type="checkbox" name="active" defaultChecked={v.is_active} aria-label="Active" />,
          v.anchor ?? "",
          <form key="f" id={`o-${v.value}`} action={saveOption}><input type="hidden" name="list" value={list} /><input type="hidden" name="value" value={v.value} /><Submit secondary>Save</Submit></form>])} />
        <form action={addOption} className="inline-form">
          <input type="hidden" name="list" value={list} />
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="nl">New value</label><input className="govuk-input govuk-input--width-20" id="nl" name="label" required /></div>
          <Submit secondary>Add</Submit>
        </form>
      </>
    );
  } else if (tab === "fields") {
    const fields = await rows(f, "select table_name, key, label, type, choices, is_required, is_active, help from field_definition order by table_name, sort_order, label");
    body = (
      <>
        <Table head={["Object", "Field", "Type", "Choices", "Required", "Status", ""]} empty="No custom fields yet." rows={fields.map((x) => [
          x.table_name.replace(/_/g, " "), x.label, x.type, (x.choices ?? []).join(", "), x.is_required ? "Yes" : "No",
          <Tag key="s" label={x.is_active ? "Active" : "Retired"} tone={x.is_active ? "green" : "grey"} />,
          <form key="f" action={toggleField}><input type="hidden" name="table" value={x.table_name} /><input type="hidden" name="key" value={x.key} /><Submit secondary>{x.is_active ? "Retire" : "Restore"}</Submit></form>])} />
        <form action={addField} className="inline-form">
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="ft">Object</label>
            <select className="govuk-select" id="ft" name="table">{OBJECTS.map((o) => <option key={o} value={o}>{o.replace(/_/g, " ")}</option>)}</select></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="fl">Label</label><input className="govuk-input govuk-input--width-10" id="fl" name="label" required /></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="fty">Type</label>
            <select className="govuk-select" id="fty" name="type">{["text", "longtext", "number", "money", "date", "boolean", "select", "url"].map((t) => <option key={t}>{t}</option>)}</select></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="fc">Choices</label><input className="govuk-input govuk-input--width-20" id="fc" name="choices" placeholder="For a list: A, B, C" /></div>
          <Submit secondary>Add field</Submit>
        </form>
      </>
    );
  } else if (tab === "transitions") {
    const ts = await rows(f, `select from_value, to_value, label('engagements.stage', from_value) as from_label, label('engagements.stage', to_value) as to_label, checks, allowed_access_roles
                              from transition where list = 'engagements.stage' order by (select sort_order from option where list = 'engagements.stage' and value = from_value), to_value`);
    const stages = await rows(f, "select value, label from option where list = 'engagements.stage' and is_active order by sort_order");
    body = (
      <>
        {!ts.length && <p className="govuk-body">No stage rules: grants move between any stages.</p>}
        <Table head={["From", "To", "Checks that must pass", "Who may move it", ""]} empty="" rows={ts.map((t) => [t.from_label, t.to_label, (t.checks ?? []).join(", ") || "None",
          (t.allowed_access_roles ?? []).join(", ") || "Anyone on staff",
          <form key="f" action={removeTransition}><input type="hidden" name="from" value={t.from_value} /><input type="hidden" name="to" value={t.to_value} /><Submit warning>Remove</Submit></form>])} />
        <form action={addTransition} className="inline-form">
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="tf">From</label>
            <select className="govuk-select" id="tf" name="from">{stages.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="tt">To</label>
            <select className="govuk-select" id="tt" name="to">{stages.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="tc">Checks</label>
            <input className="govuk-input govuk-input--width-20" id="tc" name="checks" placeholder="has_budget_lines, diligence_clear" /></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="tr">Access roles</label><input className="govuk-input govuk-input--width-10" id="tr" name="roles" placeholder="approver" /></div>
          <Submit secondary>Add rule</Submit>
        </form>
        <p className="govuk-body-s muted">Checks: has_budget_lines, eligible, diligence_clear, reviews_complete, approved, agreement_executed, payments_scheduled, reports_closed, payments_settled.</p>
      </>
    );
  } else if (tab === "messages") {
    const ts = await rows(f, "select key, trigger_event, audience, channel, subject, body, is_active from message_template order by key");
    body = <Table head={["Message", "When", "To", "Channel", "Status", ""]} empty="No message templates." rows={ts.map((t) => [
      <span key="m"><strong>{t.subject}</strong><br /><small className="muted">{t.body}</small></span>, <code key="t">{t.trigger_event}</code>, t.audience, t.channel,
      <Tag key="s" label={t.is_active ? "On" : "Off"} tone={t.is_active ? "green" : "grey"} />,
      <form key="f" action={toggleTemplate}><input type="hidden" name="key" value={t.key} /><Submit secondary>{t.is_active ? "Turn off" : "Turn on"}</Submit></form>])} />;
  } else if (tab === "reviews") {
    const rs = await rows(f, "select key, stage_order, stage_name, mode, rubric_form_key, reviewers_per_application, is_blind from review_process order by key, stage_order");
    const forms = await rows(f, "select key, version, title, label('form_responses.purpose', purpose) as purpose, status from form_definition order by key, version");
    body = (
      <>
        <Table head={["Process", "Order", "Stage", "Mode", "Rubric form", "Reviewers each", "Blind"]} empty="No review processes."
          rows={rs.map((r) => [r.key, r.stage_order, r.stage_name, r.mode, r.rubric_form_key ?? "", r.reviewers_per_application ?? "", r.is_blind ? "Yes" : "No"])} />
        <h3 className="govuk-heading-s">Forms</h3>
        <Table head={["Form", "Version", "Purpose", "Status"]} empty="No forms." rows={forms.map((x) => [x.title, x.version, x.purpose, <Tag key="s" label={x.status} tone={x.status === "published" ? "green" : "grey"} />])} />
      </>
    );
  } else if (tab === "access") {
    const grants = await rows(f,
      `select r.id, u.name, u.kind, label('users.status', u.status) as status, ar.label as role, r.start_date,
              coalesce(sa.name, ap.name, e.grant_code) as scope
       from user_access_roles r join users u on u.id = r.user_id join access_role ar on ar.key = r.access_role
       left join strategic_areas sa on sa.id = r.strategic_area_id left join application_programs ap on ap.id = r.application_program_id left join engagements e on e.id = r.engagement_id
       where (r.end_date is null or r.end_date >= current_date) order by u.kind, u.name, ar.label`);
    const [users, roles, areas, programs, engs] = await Promise.all([
      rows(f, "select id, name from users where kind = 'person' and status in ('active', 'invited') order by name"),
      rows(f, "select key, label from access_role order by label"),
      rows(f, "select id, name from strategic_areas order by name"),
      rows(f, "select id, name from application_programs order by name"),
      rows(f, "select id, grant_code, project_title from engagements order by grant_code desc"),
    ]);
    body = (
      <>
        <Table head={["User", "Status", "Access role", "Limited to", "Since", ""]} rows={grants.map((g) => [g.name, g.status, g.role, g.scope ?? "Everything", day(g.start_date),
          g.kind === "person" ? <form key="f" action={endRole}><input type="hidden" name="id" value={g.id} /><Submit warning>End</Submit></form> : ""])} />
        <form action={grantRole} className="inline-form">
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="gu">User</label>
            <select className="govuk-select" id="gu" name="user">{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="gr">Role</label>
            <select className="govuk-select" id="gr" name="role">{roles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select></div>
          <div className="govuk-form-group"><label className="govuk-label" htmlFor="gs">Limited to</label>
            <select className="govuk-select" id="gs" name="scope"><option value="">Everything</option>
              <optgroup label="Strategic areas">{areas.map((a) => <option key={a.id} value={`a:${a.id}`}>{a.name}</option>)}</optgroup>
              <optgroup label="Application programs">{programs.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.name}</option>)}</optgroup>
              <optgroup label="Grants">{engs.map((e) => <option key={e.id} value={`e:${e.id}`}>{`${e.grant_code} ${e.project_title}`}</option>)}</optgroup>
            </select></div>
          <Submit secondary>Grant access</Submit>
        </form>
      </>
    );
  } else if (tab === "connections") {
    const cs = await rows(f, "select c.key, c.kind, c.provider, c.is_enabled, u.name as service from connection c left join users u on u.id = c.service_user_id order by c.kind, c.key");
    body = (
      <>
        <Table head={["Connection", "Kind", "Provider", "Acts as", "Status", ""]} empty="No connections." rows={cs.map((x) => [x.key, x.kind.replace(/_/g, " "), x.provider, x.service ?? "",
          <Tag key="s" label={x.is_enabled ? "On" : "Off"} tone={x.is_enabled ? "green" : "grey"} />,
          <form key="f" action={toggleConnection}><input type="hidden" name="key" value={x.key} /><Submit secondary>{x.is_enabled ? "Turn off" : "Turn on"}</Submit></form>])} />
        <p className="govuk-body-s muted">Secrets live in the host&apos;s secret store as CONNECTION_&lt;KEY&gt;_&lt;NAME&gt;, never here.</p>
      </>
    );
  } else if (tab === "settings") {
    const st = Object.fromEntries((await rows(f, "select key, value #>> '{}' as v from setting")).map((r) => [r.key, r.v]));
    const own = await rows(f, "select id, name, city from organizations where is_own_entity order by name");
    const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    body = (
      <form action={saveSettings}>
        <div className="govuk-form-group"><label className="govuk-label" htmlFor="sm">Fiscal year starts</label>
          <select className="govuk-select" id="sm" name="month" defaultValue={st.fiscal_year_start_month}>{months.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></div>
        <div className="govuk-form-group"><label className="govuk-label" htmlFor="sc">Base currency</label><input className="govuk-input govuk-input--width-3" id="sc" name="currency" defaultValue={st.base_currency} maxLength={3} /></div>
        <div className="govuk-form-group"><label className="govuk-label" htmlFor="sp">Grant code prefix</label><input className="govuk-input govuk-input--width-5" id="sp" name="prefix" defaultValue={st.grant_code_prefix} /></div>
        <Submit>Save settings</Submit>
        <h2 className="govuk-heading-s" style={{ marginTop: 32 }}>Your own records</h2>
        <p className="govuk-body">Letters and agreements use your name, place and website from these.</p>
        <ul className="govuk-list">{own.map((o) => <li key={o.id}><Link className="govuk-link" href={`/staff/organizations/${o.id}`}>{o.name}</Link>{o.city ? "" : <span className="muted"> (no city yet)</span>}</li>)}</ul>
      </form>
    );
  } else if (tab === "changes") {
    const cs = await rows(f,
      `select a.at, coalesce(u.name, a.actor) as who, a.table_name, a.action,
              coalesce(a.new_row ->> 'name', a.new_row ->> 'grant_code', a.new_row ->> 'project_title', a.old_row ->> 'name', a.new_row ->> 'key', a.new_row ->> 'label') as what,
              case when a.action = 'UPDATE' and a.old_row is not null then
                (select string_agg(k, ', ') from jsonb_object_keys(a.new_row) k where a.new_row -> k is distinct from a.old_row -> k and k not in ('updated_at')) end as fields
       from audit_log a left join users u on u.id = a.actor_user_id order by a.id desc limit 60`);
    body = <Table head={["When", "Who", "Record", "What", "Change"]} rows={cs.map((c) => [new Date(c.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }), c.who ?? "",
      `${c.table_name.replace(/_/g, " ")}${c.what ? `: ${c.what}` : ""}`, c.action.toLowerCase(), c.fields ?? ""])} />;
  }

  return (
    <>
      <PageHead title="Admin" caption={s.funderName} />
      <Notice sp={sp} />
      <SideLayout navLabel="Admin sections"
        nav={<SubNav link={Link} items={TABS.map(([k, l]) => ({ label: l, href: `/staff/admin?tab=${k}`, current: k === tab }))} />}>
        <Section title={TABS.find(([k]) => k === tab)?.[1] ?? ""}>{body}</Section>
      </SideLayout>
    </>
  );
}
