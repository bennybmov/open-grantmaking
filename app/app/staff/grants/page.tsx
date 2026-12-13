// Grants: a board by stage (the default) or a filterable list, from engagement_summary.
import Link from "next/link";
import { A, ButtonLink, FilterChip, Notice, PageHead, Table, Tag } from "@/components/ui";
import { rows } from "@/lib/db";
import { money } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { words } from "@/lib/words";

type SP = Record<string, string | undefined>;

export default async function Grants({ searchParams }: { searchParams: Promise<SP> }) {
  const s = await requireSurface("staff");
  const sp = await searchParams;
  const f = s.funder, w = await words(f);
  const view = sp.view === "list" ? "list" : "board";
  const stages = await rows<{ value: string; label: string; anchor: string }>(f,
    "select value, label, anchor from option where list = 'engagements.stage' and is_active order by sort_order");
  const areas = await rows<{ name: string }>(f, "select name from strategic_areas order by name");
  const programs = await rows<{ name: string }>(f, "select name from application_programs order by name");

  const where: string[] = [], params: unknown[] = [];
  // Each filter's "$" becomes its own numbered parameter, however many times it appears.
  const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replaceAll("$", `$${params.length}`)); };
  if (sp.stage) add("e.stage = $", sp.stage);
  if (sp.anchor) add("s.stage_anchor = $", sp.anchor);
  if (sp.area) add("(s.strategic_area = $ or s.initiative = $)", sp.area);
  if (sp.program) add("s.application_program = $", sp.program);
  if (sp.q) add("(s.grant_code ilike $ or s.recipient ilike $ or s.project_title ilike $)", `%${sp.q}%`);
  const grants = await rows(f,
    `select s.*, e.stage as stage_value from engagement_summary s join engagements e on e.id = s.id
     ${where.length ? "where " + where.join(" and ") : ""} order by s.grant_code desc`, params);

  const counts = await rows<{ stage: string; n: number }>(f, "select stage, count(*)::int as n from engagements group by stage");
  const countOf = (v: string) => counts.find((c) => c.stage === v)?.n ?? 0;
  const qs = (patch: SP) => {
    const merged: SP = { ...sp, done: undefined, error: undefined, ...patch };
    const p = new URLSearchParams(Object.entries(merged).filter((e): e is [string, string] => !!e[1]));
    return `/staff/grants?${p}`;
  };

  return (
    <>
      <PageHead title={w.engagement.many}
        actions={<>
          <ButtonLink link={Link} variant="secondary" href={qs({ view: view === "board" ? "list" : "board" })}>{view === "board" ? "List" : "Board"}</ButtonLink>
          <ButtonLink link={Link} href="/staff/grants/new">{`New ${w.engagement.one.toLowerCase()}`}</ButtonLink>
        </>} />
      <Notice sp={sp} />
      <div className="chips" style={{ marginBottom: "var(--cds-space-4)" }}>
        <FilterChip link={Link} href={qs({ stage: undefined, anchor: undefined })} pressed={!sp.stage && !sp.anchor}>All</FilterChip>
        {stages.filter((st) => countOf(st.value) > 0).map((st) => (
          <FilterChip key={st.value} link={Link} href={qs({ stage: st.value, anchor: undefined })} pressed={sp.stage === st.value} count={countOf(st.value)}>{st.label}</FilterChip>
        ))}
      </div>
      <form className="filters" method="get">
        <input type="hidden" name="view" value={view} />
        <div className="govuk-form-group">
          <label className="govuk-label" htmlFor="q">Search</label>
          <input className="govuk-input" id="q" name="q" defaultValue={sp.q ?? ""} style={{ width: 220 }} />
        </div>
        <div className="govuk-form-group">
          <label className="govuk-label" htmlFor="stage">Stage</label>
          <select className="govuk-select" id="stage" name="stage" defaultValue={sp.stage ?? ""}>
            <option value="">Any</option>
            {stages.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
          </select>
        </div>
        <div className="govuk-form-group">
          <label className="govuk-label" htmlFor="area">{w.strategic_area.one}</label>
          <select className="govuk-select" id="area" name="area" defaultValue={sp.area ?? ""}>
            <option value="">Any</option>
            {areas.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}
          </select>
        </div>
        {programs.length > 0 && (
          <div className="govuk-form-group">
            <label className="govuk-label" htmlFor="program">{w.application_program.one}</label>
            <select className="govuk-select" id="program" name="program" defaultValue={sp.program ?? ""}>
              <option value="">Any</option>
              {programs.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}
            </select>
          </div>
        )}
        <button className="govuk-button govuk-button--secondary" type="submit">Filter</button>
        {(sp.q || sp.stage || sp.area || sp.program || sp.anchor) && <A href={`/staff/grants?view=${view}`}>Clear</A>}
      </form>

      {view === "board" ? (
        <div className="board">
          {stages.filter((st) => !sp.stage || st.value === sp.stage).map((st) => {
            const cards = grants.filter((g) => g.stage_value === st.value);
            return (
              <div className="board-col" key={st.value}>
                <h3><span>{st.label}</span><span className="muted">{cards.length}</span></h3>
                {cards.map((g) => (
                  <Link key={g.id} className="card" href={`/staff/grants/${g.grant_code}`}>
                    <strong>{g.recipient}</strong>
                    <small>{g.project_title}</small>
                    <small>{g.grant_code}{g.committed_amount ? ` · ${money(g.committed_amount, g.currency)}` : g.requested_amount ? ` · asks ${money(g.requested_amount, g.currency)}` : ""}</small>
                    {g.days_in_stage !== null && <small>{Math.round(g.days_in_stage)} days in stage</small>}
                  </Link>
                ))}
              </div>
            );
          })}
        </div>
      ) : (
        <Table head={[w.engagement.one, w.organization.one, w.strategic_area.one, "Stage", "Committed", "Paid", "Next step"]} numeric={[4, 5]}
          empty={`No ${w.engagement.many.toLowerCase()} match.`}
          rows={grants.map((g) => [
            <span key="c" style={{ whiteSpace: "nowrap" }}><A href={`/staff/grants/${g.grant_code}`}>{g.grant_code}</A></span>,
            <span key="r">{g.recipient}<br /><span className="muted">{g.project_title}</span></span>,
            g.strategic_area ?? "", <Tag key="t" value={g.stage_anchor} label={g.stage} />,
            money(g.committed_amount, g.currency), money(g.paid_amount, g.currency), g.next_step ?? ""])} />
      )}
    </>
  );
}
