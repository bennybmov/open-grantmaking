// New grant: starts at the first stage, with the ask as one budget line and the person creating it as owner.
import { Field, Notice, PageHead, Submit } from "@/components/ui";
import { rows } from "@/lib/db";
import { requireSurface } from "@/lib/session";
import { lists, words } from "@/lib/words";
import { createGrant } from "../_lib/actions";

export default async function NewGrant({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("staff");
  const sp = await searchParams;
  const f = s.funder, w = await words(f);
  const orgs = await rows(f, "select id, name from organizations where not is_own_entity order by name");
  const people = await rows(f, "select id, name from contacts c where not exists (select 1 from contact_summary x where x.id = c.id and x.relationship in ('Staff', 'Board')) order by name");
  const areas = await rows(f, "select id, name, label('strategic_areas.type', type) as type from strategic_areas where status <> 'closed' order by name");
  const programs = await rows(f, "select p.id, p.name, a.name as area from application_programs p join strategic_areas a on a.id = p.strategic_area_id order by p.name");
  const l = await lists(f, "engagements.grant_type", "engagements.source");
  return (
    <>
      <PageHead title={`New ${w.engagement.one.toLowerCase()}`} />
      <Notice sp={sp} />
      <form action={createGrant} style={{ maxWidth: 640 }}>
        <Field label="Title">
          <input className="govuk-input" name="title" required />
        </Field>
        <Field label="Purpose">
          <textarea className="govuk-textarea" name="purpose" rows={3} />
        </Field>
        <Field label="Recipient">
          <select className="govuk-select" name="recipient" required defaultValue="">
            <option value="" disabled>Choose</option>
            <optgroup label={w.organization.many}>{orgs.map((o) => <option key={o.id} value={`org:${o.id}`}>{o.name}</option>)}</optgroup>
            <optgroup label={w.contact.many}>{people.map((o) => <option key={o.id} value={`person:${o.id}`}>{o.name}</option>)}</optgroup>
          </select>
        </Field>
        <Field label={w.strategic_area.one}>
          <select className="govuk-select" name="strategic_area" defaultValue="">
            <option value="">Use the application program's</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.type})</option>)}
          </select>
        </Field>
        {programs.length > 0 && (
          <Field label={w.application_program.one}>
            <select className="govuk-select" name="application_program" defaultValue="">
              <option value="">None</option>
              {programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        )}
        <Field label="Grant type">
          <select className="govuk-select" name="grant_type" defaultValue="general_operating">
            {(l["engagements.grant_type"] ?? []).map(([v, lab]) => <option key={v} value={v}>{lab}</option>)}
          </select>
        </Field>
        <Field label="Source">
          <select className="govuk-select" name="source" defaultValue="invited">
            {(l["engagements.source"] ?? []).map(([v, lab]) => <option key={v} value={v}>{lab}</option>)}
          </select>
        </Field>
        <Field label="Requested amount">
          <input className="govuk-input govuk-input--width-10" name="amount" inputMode="decimal" />
        </Field>
        <Submit>{`Create ${w.engagement.one.toLowerCase()}`}</Submit>
      </form>
    </>
  );
}
