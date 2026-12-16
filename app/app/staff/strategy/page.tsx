// Strategy: strategic areas as a tree with their grants and money, then the application programs that take applications.
import { A, Notice, PageHead, Section, Submit, Table, Tag } from "@/components/ui";
import { rows } from "@/lib/db";
import { day, money } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { lists, words } from "@/lib/words";
import { text, write } from "../admin/_lib/act";

const num = (f: FormData, k: string) => { const v = (text(f, k) ?? "").replace(/[$,\s]/g, ""); return v ? Number(v) : null; };

export default async function Strategy({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("staff");
  const sp = await searchParams, f = s.funder, w = await words(f);
  const areas = await rows(f,
    `select a.id, a.name, a.parent_area_id, label('strategic_areas.type', a.type) as type, label('strategic_areas.status', a.status) as status, a.status as status_value,
            a.thesis, c.name as owner,
            (select count(*) from engagement_summary e where (e.strategic_area = a.name or e.initiative = a.name) and e.stage_anchor in ('approved', 'active', 'paused')) as active,
            (select count(*) from engagement_summary e where (e.strategic_area = a.name or e.initiative = a.name) and e.stage_anchor in ('pre_award', 'decision_pending')) as pipeline,
            (select coalesce(sum(e.committed_amount), 0) from engagement_summary e where (e.strategic_area = a.name or e.initiative = a.name) and e.stage_anchor in ('approved', 'active', 'paused', 'complete')) as committed
     from strategic_areas a left join contacts c on c.id = a.owner_id order by a.name`);
  const programs = await rows(f,
    `select p.id, p.name, a.name as area, label('application_programs.status', p.status) as status, p.status as status_value, p.opens_date, p.closes_date, p.decision_date,
            p.minimum_award_amount, p.maximum_award_amount,
            (select string_agg(x.stage || ' ' || x.n, ', ' order by x.stage) from (select stage, count(*) as n from engagement_summary e where e.application_program = p.name group by stage) x) as by_stage
     from application_programs p join strategic_areas a on a.id = p.strategic_area_id order by p.opens_date desc nulls last`);

  const [staff, processes, l] = await Promise.all([
    rows(f, "select id, name from contact_summary where relationship = 'Staff' order by name"),
    rows(f, "select distinct key from review_process order by key"),
    lists(f, "strategic_areas.type", "application_programs.status"),
  ]);

  async function addArea(form: FormData) {
    "use server";
    const name = text(form, "name");
    await write("/staff/strategy", `Added ${name}.`, async (c) => {
      if (!name) throw new Error("Give it a name");
      await c.query("insert into strategic_areas (name, type, parent_area_id, status, owner_id, thesis, start_date) values ($1, $2, $3, 'active', $4, $5, current_date)",
        [name, text(form, "type") ?? "strategic_area", text(form, "parent"), text(form, "owner"), text(form, "thesis")]);
    });
  }
  async function addProgram(form: FormData) {
    "use server";
    const name = text(form, "name");
    await write("/staff/strategy", `Added ${name}.`, async (c) => {
      if (!name) throw new Error("Give it a name");
      if (!text(form, "area")) throw new Error("Choose the area it funds");
      await c.query(`insert into application_programs (name, strategic_area_id, status, opens_date, closes_date, decision_date, minimum_award_amount, maximum_award_amount,
                       review_process, application_link) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [name, text(form, "area"), text(form, "status") ?? "planned", text(form, "opens"), text(form, "closes"), text(form, "decision"),
         num(form, "min"), num(form, "max"), text(form, "process"), text(form, "link")]);
    });
  }

  // Lay the areas out as a tree: each top-level area followed by its children, indented.
  const children = (pid: string | null) => areas.filter((a) => a.parent_area_id === pid);
  const ordered: { a: any; depth: number }[] = [];
  const walk = (pid: string | null, depth: number) => children(pid).forEach((a) => { ordered.push({ a, depth }); walk(a.id, depth + 1); });
  walk(null, 0);

  return (
    <>
      <PageHead title="Strategy" />
      <Notice sp={sp} />
      <Section title={w.strategic_area.many}>
        <Table head={["Name", "Type", "Status", "Owner", "Active", "Pipeline", "Committed"]} numeric={[4, 5, 6]}
          rows={ordered.map(({ a, depth }) => [
            <span key="n" style={{ paddingLeft: depth * 24 }}><A href={`/staff/strategy/${a.id}`}>{a.name}</A>{a.thesis && <><br /><small className="muted">{a.thesis}</small></>}</span>,
            a.type, <Tag key="s" label={a.status} tone={a.status_value === "active" ? "green" : "grey"} />, a.owner ?? "", a.active, a.pipeline, money(a.committed)])} />
        <details className="govuk-details" style={{ marginTop: 12 }}>
          <summary className="govuk-details__summary"><span className="govuk-details__summary-text">{`Add a ${w.strategic_area.one.toLowerCase()}`}</span></summary>
          <div className="govuk-details__text">
            <form action={addArea}>
              <div className="govuk-form-group"><label className="govuk-label" htmlFor="sa-name">Name</label><input className="govuk-input" id="sa-name" name="name" required /></div>
              <div className="inline-form">
                <div className="govuk-form-group"><label className="govuk-label" htmlFor="sa-type">Type</label>
                  <select className="govuk-select" id="sa-type" name="type" defaultValue="strategic_area">{(l["strategic_areas.type"] ?? []).map(([v, lab]) => <option key={v} value={v}>{lab}</option>)}</select></div>
                <div className="govuk-form-group"><label className="govuk-label" htmlFor="sa-parent">Part of</label>
                  <select className="govuk-select" id="sa-parent" name="parent" defaultValue=""><option value="">Nothing, it is top level</option>
                    {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
                <div className="govuk-form-group"><label className="govuk-label" htmlFor="sa-owner">Owner</label>
                  <select className="govuk-select" id="sa-owner" name="owner" defaultValue={s.user.contactId ?? ""}><option value="">No one yet</option>
                    {staff.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
              </div>
              <div className="govuk-form-group"><label className="govuk-label" htmlFor="sa-thesis">Thesis</label>
                <div className="govuk-hint">One sentence on what this area is trying to change.</div>
                <textarea className="govuk-textarea" id="sa-thesis" name="thesis" rows={2} /></div>
              <Submit>Add</Submit>
            </form>
          </div>
        </details>
      </Section>
      <Section title={w.application_program.many}>
        <Table head={["Name", w.strategic_area.one, "Status", "Open", "Close", "Decision", "Award range", "Applications"]} empty={`No ${w.application_program.many.toLowerCase()}.`}
          rows={programs.map((p) => [<A key="n" href={`/staff/strategy/${p.id}`}>{p.name}</A>, p.area,
            <Tag key="s" label={p.status} tone={p.status_value === "open" ? "green" : p.status_value === "decided" ? "grey" : "blue"} />,
            day(p.opens_date), day(p.closes_date), day(p.decision_date),
            p.minimum_award_amount || p.maximum_award_amount ? `${money(p.minimum_award_amount)} to ${money(p.maximum_award_amount)}` : "",
            p.by_stage ? <A key="g" href={`/staff/grants?program=${encodeURIComponent(p.name)}`}>{p.by_stage}</A> : "None yet"])} />
        {areas.length > 0 && (
          <details className="govuk-details" style={{ marginTop: 12 }}>
            <summary className="govuk-details__summary"><span className="govuk-details__summary-text">{`Add a ${w.application_program.one.toLowerCase()}`}</span></summary>
            <div className="govuk-details__text">
              <form action={addProgram}>
                <div className="govuk-form-group"><label className="govuk-label" htmlFor="ap-name">Name</label><input className="govuk-input" id="ap-name" name="name" required /></div>
                <div className="inline-form">
                  <div className="govuk-form-group"><label className="govuk-label" htmlFor="ap-area">{w.strategic_area.one}</label>
                    <select className="govuk-select" id="ap-area" name="area">{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
                  <div className="govuk-form-group"><label className="govuk-label" htmlFor="ap-status">Status</label>
                    <div className="govuk-hint">Open shows it to applicants in the portal.</div>
                    <select className="govuk-select" id="ap-status" name="status" defaultValue="planned">{(l["application_programs.status"] ?? []).map(([v, lab]) => <option key={v} value={v}>{lab}</option>)}</select></div>
                  <div className="govuk-form-group"><label className="govuk-label" htmlFor="ap-process">Review process</label>
                    <select className="govuk-select" id="ap-process" name="process" defaultValue={processes[0]?.key ?? ""}><option value="">None</option>
                      {processes.map((r) => <option key={r.key} value={r.key}>{r.key}</option>)}</select></div>
                </div>
                <div className="inline-form">
                  <div className="govuk-form-group"><label className="govuk-label" htmlFor="ap-opens">Opens</label><input className="govuk-input" type="date" id="ap-opens" name="opens" /></div>
                  <div className="govuk-form-group"><label className="govuk-label" htmlFor="ap-closes">Closes</label><input className="govuk-input" type="date" id="ap-closes" name="closes" /></div>
                  <div className="govuk-form-group"><label className="govuk-label" htmlFor="ap-decision">Decisions by</label><input className="govuk-input" type="date" id="ap-decision" name="decision" /></div>
                </div>
                <div className="inline-form">
                  <div className="govuk-form-group"><label className="govuk-label" htmlFor="ap-min">Smallest award</label><input className="govuk-input govuk-input--width-10" id="ap-min" name="min" inputMode="decimal" /></div>
                  <div className="govuk-form-group"><label className="govuk-label" htmlFor="ap-max">Largest award</label><input className="govuk-input govuk-input--width-10" id="ap-max" name="max" inputMode="decimal" /></div>
                  <div className="govuk-form-group"><label className="govuk-label" htmlFor="ap-link">Public page (optional)</label><input className="govuk-input" type="url" id="ap-link" name="link" /></div>
                </div>
                <Submit>Add</Submit>
              </form>
            </div>
          </details>
        )}
      </Section>
    </>
  );
}
