// The activity timeline for any record: interactions, messages and tasks linked to it, newest first.
import { type FunderKey, rows } from "@/lib/db";
import { day } from "@/lib/format";

export async function Timeline({ funder, column, id }: { funder: FunderKey; column: "organization_id" | "contact_id" | "engagement_id"; id: string }) {
  const items = await rows(funder,
    `select distinct a.id, a.name, label('activities.type', a.type) as type, label('activities.status', a.status) as status,
            coalesce(a.activity_date, a.due_date) as at, a.activity_date is null as owed, a.summary
     from activities a join activity_links l on l.activity_id = a.id where l.${column} = $1
     order by at desc nulls last limit 30`, [id]);
  if (!items.length) return <p className="govuk-body muted">No activity yet.</p>;
  return (
    <ul className="timeline">
      {items.map((a) => (
        <li key={a.id}>
          <div className="when">{day(a.at)} · {a.type}{a.status ? ` · ${a.status}` : ""}{a.owed ? " · owed" : ""}</div>
          <div><strong>{a.name}</strong></div>
          {a.summary && <div className="muted">{String(a.summary).slice(0, 240)}</div>}
        </li>
      ))}
    </ul>
  );
}
