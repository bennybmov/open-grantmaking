"use server";
// Server actions for the staff grant pages. Each one writes as the signed-in User (asUser), so the database's own rules
// decide: stage transitions and their checks, the payment gate, locked agreements. A refusal comes back as ?error=,
// a success as ?done=, and the page shows it with the Notice component.
import { redirect } from "next/navigation";
import { asUser, row } from "@/lib/db";
import { requireSurface } from "@/lib/session";
import { runUtility } from "@/lib/utilities";

const str = (f: FormData, k: string) => { const v = f.get(k); return v === null ? "" : String(v).trim(); };
const opt = (f: FormData, k: string) => str(f, k) || null;

// Runs the work, then sends the person back to where they were with what happened. redirect() throws, so it stays
// outside the try.
async function act(form: FormData, work: () => Promise<string>) {
  const back = str(form, "back") || "/staff/grants";
  let msg: string, ok = true;
  try { msg = await work(); } catch (e) { ok = false; msg = e instanceof Error ? e.message : String(e); }
  const sep = back.includes("?") ? "&" : "?";
  redirect(`${back.split("#")[0]}${sep}${ok ? "done" : "error"}=${encodeURIComponent(msg.slice(0, 300))}${back.includes("#") ? "#" + back.split("#")[1] : ""}`);
}

async function grantId(funder: Parameters<typeof row>[0], code: string) {
  const e = await row<{ id: string }>(funder, "select id from engagements where grant_code = $1", [code]);
  if (!e) throw new Error(`No grant ${code}`);
  return e.id;
}

export async function moveStage(form: FormData) {
  const s = await requireSurface("staff");
  await act(form, async () => {
    const id = await grantId(s.funder, str(form, "code"));
    await asUser(s.funder, s.user, (c) => c.query("update engagements set stage = $2 where id = $1", [id, str(form, "stage")]));
    const l = await row(s.funder, "select label('engagements.stage', $1) as l", [str(form, "stage")]);
    return `Moved to ${l?.l}`;
  });
}

export async function closeGrant(form: FormData) {
  const s = await requireSurface("staff");
  await act(form, async () => {
    const id = await grantId(s.funder, str(form, "code"));
    await asUser(s.funder, s.user, (c) => c.query("update engagements set close_reason = $2 where id = $1", [id, opt(form, "close_reason")]));
    return "Close reason saved";
  });
}

export async function logActivity(form: FormData) {
  const s = await requireSurface("staff");
  await act(form, async () => {
    const id = await grantId(s.funder, str(form, "code"));
    const type = str(form, "type"), name = str(form, "name");
    if (!name) throw new Error("Give it a short title");
    const isTask = type === "task";
    await asUser(s.funder, s.user, async (c) => {
      const a = await c.query(
        `insert into activities (name, type, activity_date, due_date, status, assigned_to_id, summary, source)
         values ($1, $2, $3, $4, $5, $6, $7, 'manual') returning id`,
        [name, type, isTask ? null : (opt(form, "date") ?? new Date().toISOString().slice(0, 10)), isTask ? (opt(form, "due") ?? new Date().toISOString().slice(0, 10)) : null,
         isTask ? "to_do" : null, isTask ? (opt(form, "assigned") ?? s.user.contactId) : null, opt(form, "summary")]);
      await c.query("insert into activity_links (activity_id, engagement_id) values ($1, $2)", [a.rows[0].id, id]);
      if (!isTask && s.user.contactId)
        await c.query("insert into activity_links (activity_id, contact_id, party_role) values ($1, $2, 'attendee')", [a.rows[0].id, s.user.contactId]);
    });
    return isTask ? "Task added" : "Activity logged";
  });
}

export async function completeTask(form: FormData) {
  const s = await requireSurface("staff");
  await act(form, async () => {
    await asUser(s.funder, s.user, (c) =>
      c.query("update activities set status = 'done', activity_date = current_date, due_date = null where id = $1 and type = 'task'", [str(form, "id")]));
    return "Task done";
  });
}

export async function addReview(form: FormData) {
  const s = await requireSurface("staff");
  await act(form, async () => {
    const id = await grantId(s.funder, str(form, "code"));
    const type = str(form, "type");
    const names: Record<string, string> = { eligibility_screen: "Eligibility", diligence_check: "Diligence", approval: "Approval" };
    await asUser(s.funder, s.user, (c) => c.query(
      `insert into reviews (name, engagement_id, reviewer_id, type, step, outcome, requested_date, completed_date, recommended_amount, conditions, summary)
       values ($1, $2, $3, $4, $5, $6, current_date, current_date, $7, $8, $9)`,
      [`${names[type] ?? "Review"}${opt(form, "step") ? ` (${str(form, "step").replace(/_/g, " ")})` : ""}`, id, s.user.contactId, type, opt(form, "step"),
       opt(form, "outcome"), opt(form, "amount") ? Number(str(form, "amount")) : null, opt(form, "conditions"), opt(form, "summary")]));
    return type === "approval" ? "Decision recorded" : "Review recorded";
  });
}

export async function buildSchedule(form: FormData) {
  const s = await requireSurface("staff");
  await act(form, async () => {
    if (!s.user.email) throw new Error("Your user has no email to act with");
    const r = await runUtility(s.funder, ["schedules", "build", "--grant", str(form, "code"), "--as", s.user.email]);
    return `Schedule built: ${r.payments ?? 0} payments and ${r.reports ?? 0} reports added`;
  });
}

export async function generateDocument(form: FormData) {
  const s = await requireSurface("staff");
  await act(form, async () => {
    if (!s.user.email) throw new Error("Your user has no email to act with");
    const kind = str(form, "kind");
    await runUtility(s.funder, ["docgen", kind, "--grant", str(form, "code"), "--as", s.user.email]);
    return kind === "agreement" ? "Agreement drafted; it is under Documents and Agreements" : `${kind === "award" ? "Award" : "Decline"} letter generated; it is under Documents`;
  });
}

export async function setPaymentStatus(form: FormData) {
  const s = await requireSurface("staff");
  await act(form, async () => {
    const status = str(form, "status");
    if (!["approved", "paid", "on_hold", "canceled"].includes(status)) throw new Error("That is not a payment action");
    await asUser(s.funder, s.user, (c) => c.query(
      `update disbursements set status = $2, paid_date = case when $2 = 'paid' then coalesce(paid_date, current_date) else paid_date end where id = $1`,
      [str(form, "id"), status]));
    return status === "paid" ? "Payment marked paid" : status === "approved" ? "Payment approved" : "Payment updated";
  });
}

export async function setReportStatus(form: FormData) {
  const s = await requireSurface("staff");
  await act(form, async () => {
    const status = str(form, "status");
    if (!["accepted", "changes_requested", "waived", "received"].includes(status)) throw new Error("That is not a report action");
    await asUser(s.funder, s.user, (c) => c.query(
      "update reports set status = $2, staff_review_note = coalesce($3, staff_review_note) where id = $1", [str(form, "id"), status, opt(form, "note")]));
    return status === "accepted" ? "Report accepted" : status === "changes_requested" ? "Changes requested" : "Report updated";
  });
}

export async function createGrant(form: FormData) {
  const s = await requireSurface("staff");
  const recipient = str(form, "recipient");
  let code = "";
  let error: string | null = null;
  try {
    const title = str(form, "title");
    if (!title) throw new Error("A grant needs a title");
    if (!recipient) throw new Error("Choose who receives it");
    if (!opt(form, "strategic_area") && !opt(form, "application_program")) throw new Error("Choose a strategic area or an application program");
    const [kind, rid] = recipient.split(":");
    const amount = Number(str(form, "amount") || "0");
    code = await asUser(s.funder, s.user, async (c) => {
      const e = await c.query(
        `insert into engagements (project_title, purpose, organization_id, recipient_contact_id, strategic_area_id, application_program_id, grant_type, source, stage)
         values ($1, $2, $3, $4, $5, $6, $7, $8, 'idea') returning id, grant_code`,
        [title, opt(form, "purpose") ?? title, kind === "org" ? rid : null, kind === "person" ? rid : null, opt(form, "strategic_area"),
         opt(form, "application_program"), opt(form, "grant_type"), opt(form, "source")]);
      if (amount > 0)
        await c.query("insert into budget_lines (engagement_id, category, requested_amount) values ($1, $2, $3)",
          [e.rows[0].id, str(form, "grant_type") === "general_operating" ? "general_operating" : "other_direct", amount]);
      if (s.user.contactId)
        await c.query("insert into roles (contact_id, engagement_id, role, is_primary) values ($1, $2, 'relationship_owner', true)", [s.user.contactId, e.rows[0].id]);
      return e.rows[0].grant_code as string;
    });
  } catch (e) { error = e instanceof Error ? e.message : String(e); }
  if (error) redirect(`/staff/grants/new?error=${encodeURIComponent(error)}`);
  redirect(`/staff/grants/${code}?done=${encodeURIComponent("Grant created")}`);
}
