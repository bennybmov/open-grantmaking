// Findings: what the utilities found and proposed, waiting for a person. Accept all, accept chosen changes, or dismiss.
import { A, Notice, PageHead, Section, Submit, Table, Tag } from "@/components/ui";
import { rows } from "@/lib/db";
import { day } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { words } from "@/lib/words";
import { utility } from "../admin/_lib/act";

const SPECIAL: Record<string, string> = {
  _identifiers: "Add identifiers", _classifications: "Add classifications", _create_contact: "Create person", _merge_from: "Merge the duplicate into this record",
  _create_user: "Create sign-in (no access roles)", _create_organization: "Create organization",
};
const label = (k: string) => SPECIAL[k] ?? k.replace(/_/g, " ").replace(/^irs /, "IRS ").replace(/^./, (c) => c.toUpperCase());

function value(k: string, v: any, names: Record<string, string>): string {
  if (k === "_merge_from") return names[v] ?? String(v);
  if (k === "_identifiers") return (v ?? []).map((i: any) => `${i.scheme} ${i.value}`).join(", ");
  if (k === "_classifications") return (v ?? []).map((c: any) => `${c.scheme} ${c.code}`).join(", ");
  if (k === "_create_contact" || k === "_create_user" || k === "_create_organization") return [v?.name, v?.email, v?.website].filter(Boolean).join(", ");
  if (v === null || v === undefined) return "";
  if (Array.isArray(v)) return v.map((x) => (typeof x === "object" ? value("", x, names) : String(x))).join(", ");
  if (typeof v === "object") return Object.entries(v).filter(([, x]) => x !== null && x !== "").map(([a, x]) => `${label(a)}: ${typeof x === "object" ? JSON.stringify(x) : x}`).join(", ");
  return String(v);
}

export default async function Findings({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("staff");
  const sp = await searchParams, f = s.funder, w = await words(f);
  const pending = await rows(f,
    `select x.id, x.name, label('findings.kind', x.kind) as kind, label('findings.source', x.source) as source, x.fetched_date, x.match_confidence, x.summary,
            x.proposed_changes, o.id as org_id, o.name as org, c.id as contact_id, c.name as contact, e.grant_code
     from findings x left join organizations o on o.id = x.organization_id left join contacts c on c.id = x.contact_id left join engagements e on e.id = x.engagement_id
     where x.status = 'pending' order by label('findings.kind', x.kind), x.fetched_date desc`);
  const history = await rows(f,
    `select x.name, label('findings.kind', x.kind) as kind, label('findings.status', x.status) as status, x.status as status_value, x.fetched_date, r.name as reviewer, x.reviewed_date
     from findings x left join contacts r on r.id = x.reviewed_by_id where x.status <> 'pending' order by coalesce(x.reviewed_date, x.fetched_date) desc limit 60`);
  // Names for any records a finding proposes to merge, so the change reads as a name rather than an id.
  const mergeIds = pending.map((p) => p.proposed_changes?._merge_from).filter(Boolean);
  const names = Object.fromEntries((await rows(f, "select id, name from organizations where id = any($1) union all select id, name from contacts where id = any($1)", [mergeIds])).map((r) => [r.id, r.name]));

  async function accept(form: FormData) {
    "use server";
    const me = await requireSurface("staff");
    const id = String(form.get("id")), fields = form.getAll("field").map(String), all = String(form.get("all") ?? "") === "1";
    await utility("/staff/findings", ["findings", "accept", id, "--as", String(me.user.email), ...(!all && fields.length ? ["--fields", fields.join(",")] : [])],
      (r) => `Accepted${r.applied?.length ? `: ${r.applied.map((a: string) => label(a).toLowerCase()).join(", ")}` : ""}.`);
  }
  async function dismiss(form: FormData) {
    "use server";
    const me = await requireSurface("staff");
    await utility("/staff/findings", ["findings", "dismiss", String(form.get("id")), "--as", String(me.user.email)], () => "Dismissed.");
  }

  const kinds = [...new Set(pending.map((p) => p.kind))];
  return (
    <>
      <PageHead title={w.finding.many} caption={`${pending.length} waiting`} />
      <Notice sp={sp} />
      {!pending.length && <p className="govuk-body">Nothing is waiting.</p>}
      {kinds.map((k) => (
        <Section key={k} title={k}>
          {pending.filter((p) => p.kind === k).map((p) => {
            const changes = Object.entries(p.proposed_changes ?? {});
            return (
              <div key={p.id} className="card" style={{ marginBottom: 16, padding: 16 }}>
                <strong>{p.name}</strong>
                <small>
                  {p.source} · {day(p.fetched_date)}{p.match_confidence ? ` · ${p.match_confidence}% match` : ""}
                  {p.org_id && <> · <A href={`/staff/organizations/${p.org_id}`}>{p.org}</A></>}
                  {p.contact_id && <> · <A href={`/staff/people/${p.contact_id}`}>{p.contact}</A></>}
                  {p.grant_code && <> · <A href={`/staff/grants/${p.grant_code}`}>{p.grant_code}</A></>}
                </small>
                {p.summary && <p className="govuk-body" style={{ margin: "8px 0" }}>{p.summary}</p>}
                <form action={accept}>
                  <input type="hidden" name="id" value={p.id} />
                  {changes.length > 0 && (
                    <div className="govuk-checkboxes govuk-checkboxes--small" style={{ margin: "8px 0" }}>
                      {changes.map(([key, v]) => (
                        <div className="govuk-checkboxes__item" key={key}>
                          <input className="govuk-checkboxes__input" type="checkbox" id={`${p.id}-${key}`} name="field" value={key} defaultChecked />
                          <label className="govuk-label govuk-checkboxes__label" htmlFor={`${p.id}-${key}`}>{label(key)}: <strong>{value(key, v, names)}</strong></label>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="govuk-button-group" style={{ marginBottom: 0 }}>
                    <Submit name="all" value={changes.length ? "" : "1"}>{changes.length ? "Accept selected" : "Mark reviewed"}</Submit>
                    <button className="govuk-button govuk-button--secondary" formAction={dismiss} type="submit">Dismiss</button>
                  </div>
                </form>
              </div>
            );
          })}
        </Section>
      ))}
      <details className="govuk-details" style={{ marginTop: 32 }}>
        <summary className="govuk-details__summary"><span className="govuk-details__summary-text">History and evidence</span></summary>
        <div className="govuk-details__text">
          <Table head={["Finding", "Kind", "Status", "Found", "Reviewed by"]}
            rows={history.map((h) => [h.name, h.kind, <Tag key="s" label={h.status} tone={h.status_value === "accepted" ? "green" : "grey"} />, day(h.fetched_date),
              h.reviewer ? `${h.reviewer}, ${day(h.reviewed_date)}` : ""])} />
        </div>
      </details>
    </>
  );
}
