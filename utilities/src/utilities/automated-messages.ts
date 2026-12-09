// Automated Messages: fires each funder's Message Templates. Every message is an Activity (Type Message,
// Source Automation) linked to its recipient and the record it is about, so nothing is sent twice and every send is on
// record. With a sending service configured (RESEND_API_KEY) messages go out and become Sent; otherwise they are
// queued as Scheduled for the sending connection to pick up.
import { type Actor, type Db, all, asActor, one } from "../lib/db.ts";

type Hit = { recordKind: "engagement" | "report" | "disbursement" | "review"; recordId: string; contactId: string; vars: Record<string, string> };

const RECIPIENT = `coalesce(
  (select r.contact_id from roles r where r.engagement_id = e.id and r.role in ('primary_contact', 'principal_investigator', 'project_contact')
   and (r.end_date is null or r.end_date >= $1::date) order by array_position(array['primary_contact', 'principal_investigator', 'project_contact'], r.role), r.is_primary desc limit 1),
  e.recipient_contact_id)`;

async function triggered(c: Db, event: string, day: string): Promise<Hit[]> {
  const [what, arg] = event.split(":");
  const rows = (sql: string) => all(c, sql, [day, arg ?? null]);
  let r: any[] = [];
  if (what === "report.due_in")
    r = await rows(`select 'report' k, rp.id rid, ${RECIPIENT} cid, e.project_title, rp.due_date::text due from reports rp join engagements e on e.id = rp.engagement_id
                    where rp.status in ('upcoming', 'changes_requested') and rp.due_date = $1::date + $2::int`);
  else if (what === "report.overdue")
    r = await rows(`select 'report' k, rp.id rid, ${RECIPIENT} cid, e.project_title, rp.due_date::text due from reports rp join engagements e on e.id = rp.engagement_id
                    where rp.status in ('upcoming', 'changes_requested') and rp.due_date <= $1::date - $2::int`);
  else if (what === "disbursement.status")
    r = await rows(`select 'disbursement' k, d.id rid, coalesce(d.payee_contact_id, ${RECIPIENT}) cid, e.project_title, d.amount::text amount from disbursements d
                    join engagements e on e.id = d.engagement_id where d.status = $2 and coalesce(d.paid_date, $1::date) between $1::date - 7 and $1::date and d.type <> 'repayment'`);
  else if (what === "form_response.submitted")
    r = await rows(`select 'engagement' k, e.id rid, f.submitted_by_id cid, e.project_title from form_responses f join engagements e on e.id = f.engagement_id
                    where f.status = 'submitted' and f.purpose = $2 and f.submitted_by_id is not null and f.submitted_date between $1::date - 7 and $1::date`);
  else if (what === "review.assigned")
    r = await rows(`select 'review' k, v.id rid, v.reviewer_id cid, e.project_title, v.due_date::text due from reviews v join engagements e on e.id = v.engagement_id
                    where v.reviewer_id is not null and v.completed_date is null and v.type = 'expert_review' and $2::text is null and $1::date is not null`);
  else if (what === "engagement.stage")
    r = await rows(`select 'engagement' k, e.id rid, u.contact_id cid, e.project_title from engagements e
                    join user_access_roles ar on ar.access_role = 'approver' join users u on u.id = ar.user_id and u.status = 'active'
                    where e.stage = $2 and $1::date is not null`);
  else throw new Error(`Unknown trigger "${event}"`);
  return r.filter((x) => x.cid).map((x) => ({ recordKind: x.k, recordId: x.rid, contactId: x.cid, vars: { "engagement.project_title": x.project_title, "report.due_date": x.due ?? "", "disbursement.amount": x.amount ?? "" } }));
}

function render(text: string, vars: Record<string, string>) {
  return text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k) => vars[k] ?? "");
}

async function send(to: string, subject: string, body: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY, from = process.env.MESSAGES_FROM;
  if (!key || !from) return false;
  const res = await fetch("https://api.resend.com/emails", { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from, to, subject, text: body }) });
  return res.ok;
}

export async function run(c: Db, svc: Actor, date?: string) {
  const day = date ?? new Date().toISOString().slice(0, 10);
  const templates = await all(c, "select * from message_template where is_active order by key");
  const out: Record<string, number> = {};
  await asActor(c, svc, async () => {
    for (const t of templates) {
      out[t.key] = 0;
      for (const h of await triggered(c, t.trigger_event, day)) {
        const key = `msg:${t.key}:${h.recordId}:${h.contactId}`;
        if (await one(c, `select 1 from activities a
                          join activity_links r on r.activity_id = a.id and r.${h.recordKind}_id = $2
                          join activity_links p on p.activity_id = a.id and p.contact_id = $3 and p.party_role = 'recipient'
                          where a.external_key = $1 or a.template = $4`, [key, h.recordId, h.contactId, t.key])) continue;
        const ct = await one(c, "select name, first_name, email from contacts where id = $1", [h.contactId]);
        const vars = { ...h.vars, "contact.first_name": ct.first_name ?? ct.name, "contact.name": ct.name };
        const subject = render(t.subject, vars), body = render(t.body, vars);
        const sent = t.channel === "email" && ct.email ? await send(ct.email, subject, body) : false;
        const a = await one<{ id: string }>(c,
          `insert into activities (name, type, activity_date, due_date, status, channel, template, summary, source, external_key)
           values ($1, 'message', $2, $3, $4, $5, $6, $7, 'automation', $8) returning id`,
          [subject, sent ? day : null, sent ? null : day, sent ? "sent" : "scheduled", t.channel, t.key, body, key]);
        await c.query("insert into activity_links (activity_id, contact_id, party_role) values ($1, $2, 'recipient')", [a!.id, h.contactId]);
        await c.query(`insert into activity_links (activity_id, ${h.recordKind}_id) values ($1, $2)`, [a!.id, h.recordId]);
        out[t.key]++;
      }
    }
  });
  return { date: day, queued_or_sent: out, sending: process.env.RESEND_API_KEY ? "Resend" : "not configured: messages are queued as Scheduled" };
}
