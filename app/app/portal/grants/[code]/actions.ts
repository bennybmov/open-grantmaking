"use server";
// Portal actions on one grant. Each one checks the person's scope again, then writes as that User.
import { redirect } from "next/navigation";
import { asUser, row } from "@/lib/db";
import { requireSurface } from "@/lib/session";
import { granteeIds, plainError } from "../../_lib/access";

async function grantFor(code: string) {
  const s = await requireSurface("portal");
  const g = await row(s.funder, "select id, grant_code, project_title from engagements where grant_code = $1 and id = any($2::uuid[])", [code, granteeIds(s.user)]);
  if (!g) redirect("/portal");
  return { s, g };
}

export async function sendMessage(code: string, form: FormData) {
  const { s, g } = await grantFor(code);
  const body = String(form.get("body") ?? "").trim();
  const subject = String(form.get("subject") ?? "").trim() || `Message about ${g.project_title}`;
  const back = `/portal/grants/${code}`;
  if (!body) redirect(`${back}?error=${encodeURIComponent("Write a message first.")}#messages`);
  let err: string | null = null;
  try {
    await asUser(s.funder, s.user, async (c) => {
      const owner = (await c.query(
        `select contact_id from roles where engagement_id = $1 and role = 'relationship_owner' and (end_date is null or end_date >= current_date)
         order by is_primary desc limit 1`, [g.id])).rows[0];
      const a = (await c.query(
        `insert into activities (name, type, activity_date, status, channel, summary, source) values ($1, 'message', current_date, 'delivered', 'portal', $2, 'portal') returning id`,
        [subject.slice(0, 200), body.slice(0, 5000)])).rows[0];
      await c.query("insert into activity_links (activity_id, contact_id, party_role) values ($1, $2, 'sender')", [a.id, s.user.contactId]);
      if (owner) await c.query("insert into activity_links (activity_id, contact_id, party_role) values ($1, $2, 'recipient')", [a.id, owner.contact_id]);
      await c.query("insert into activity_links (activity_id, engagement_id) values ($1, $2)", [a.id, g.id]);
    });
  } catch (e) { err = plainError(e); }
  redirect(err ? `${back}?error=${encodeURIComponent(err)}#messages` : `${back}?done=${encodeURIComponent("Message sent.")}#messages`);
}

export async function submitReport(code: string, reportId: string, form: FormData) {
  const { s, g } = await grantFor(code);
  const back = `/portal/grants/${code}`;
  const summary = String(form.get("summary") ?? "").trim();
  if (!summary) redirect(`${back}?error=${encodeURIComponent("Tell us how the period went before you submit.")}&report=${reportId}#reports`);
  let err: string | null = null;
  try {
    await asUser(s.funder, s.user, async (c) => {
      const r = (await c.query("select * from reports where id = $1 and engagement_id = $2 for update", [reportId, g.id])).rows[0];
      if (!r) throw new Error("That report is not part of this grant.");
      if (!["upcoming", "changes_requested"].includes(r.status)) throw new Error("This report has already been received.");
      const formKey = (await c.query(
        "select key from form_definition where purpose = 'report' and status = 'published' order by published_at desc nulls last, version desc limit 1")).rows[0]?.key ?? "report";
      const prev = (await c.query(
        "select id, form_version from form_responses where report_id = $1 and status = 'submitted' order by form_version desc limit 1", [reportId])).rows[0];
      const milestones = (await c.query("select id, name from milestones where engagement_id = $1 and status = 'active' order by sort_order", [g.id])).rows;
      const lines = (await c.query("select id, category from current_budget_lines where engagement_id = $1", [g.id])).rows;
      const answers: Record<string, unknown> = { summary, risks_and_changes: String(form.get("risks") ?? "").trim() || null, milestones: {}, spending: {} };
      for (const m of milestones) {
        const progress = String(form.get(`progress_${m.id}`) ?? "");
        const pctRaw = String(form.get(`percent_${m.id}`) ?? "").trim();
        if (!progress) continue;
        const pct = progress === "complete" ? 100 : progress === "not_started" ? 0 : pctRaw === "" ? null : Math.max(0, Math.min(100, Number(pctRaw)));
        (answers.milestones as Record<string, unknown>)[m.id] = { progress, percent_complete: pct };
        await c.query(
          `insert into results (name, type, report_id, milestone_id, as_of_date, progress, percent_complete, source, verification)
           values ($1, 'milestone_progress', $2, $3, $4, $5, $6, 'grantee_report', 'provisional')`,
          [`${m.name}: ${r.name}`, reportId, m.id, r.period_end_date, progress, pct]);
      }
      for (const b of lines) {
        const raw = String(form.get(`spent_${b.id}`) ?? "").replace(/[$,\s]/g, "");
        if (raw === "") continue;
        const v = Number(raw);
        if (!Number.isFinite(v) || v < 0) throw new Error("Spending amounts must be numbers of zero or more.");
        (answers.spending as Record<string, unknown>)[b.id] = v;
        await c.query(
          `insert into results (name, type, report_id, budget_line_id, as_of_date, value, unit, source, verification)
           values ($1, 'expenditure', $2, $3, $4, $5, 'USD', 'grantee_report', 'provisional')`,
          [`Spending on ${b.category}: ${r.name}`, reportId, b.id, r.period_end_date, v]);
      }
      await c.query(
        `insert into form_responses (name, engagement_id, report_id, purpose, form_key, form_version, status, submitted_by_id, submitted_date, answers, previous_version_id)
         values ($1, $2, $3, 'report', $4, $5, 'submitted', $6, current_date, $7, $8)`,
        [`${formKey} v${(prev?.form_version ?? 0) + 1}`, g.id, reportId, formKey, (prev?.form_version ?? 0) + 1, s.user.contactId, JSON.stringify(answers), prev?.id ?? null]);
      await c.query("update reports set status = 'received' where id = $1", [reportId]);
    });
  } catch (e) { err = plainError(e); }
  redirect(err ? `${back}?error=${encodeURIComponent(err)}&report=${reportId}#reports` : `${back}?done=${encodeURIComponent("Thank you. Your report is in.")}#reports`);
}
