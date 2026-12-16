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

// ---------- Editing a grant and adding what hangs off it, so a grant made on screen can go all the way to Active ----------

const date = (f: FormData, k: string) => { const v = str(f, k); if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`${k.replace(/_/g, " ")} must be a date`); return v || null; };
const amount = (f: FormData, k: string, required = false) => {
  const v = str(f, k).replace(/[$,\s]/g, "");
  if (!v) { if (required) throw new Error("Give an amount"); return null; }
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new Error("Amounts are numbers, for example 25000");
  return n;
};

export async function updateGrant(form: FormData) {
  const s = await requireSurface("staff");
  await act(form, async () => {
    const id = await grantId(s.funder, str(form, "code"));
    const title = str(form, "title");
    if (!title) throw new Error("A grant needs a title");
    const start = date(form, "start_date"), end = date(form, "end_date");
    if (start && end && end < start) throw new Error("The end date is before the start date");
    await asUser(s.funder, s.user, (c) => c.query(
      `update engagements set project_title = $2, purpose = $3, start_date = $4, end_date = $5, grant_type = $6, reporting_cadence = $7 where id = $1`,
      [id, title, opt(form, "purpose"), start, end, opt(form, "grant_type"), opt(form, "reporting_cadence")]));
    return "Details saved";
  });
}

// Someone on the grant: a person already known, or a new one added here. Their role (signatory, primary contact, and so on)
// is what Document Generation and E-Signature read.
export async function addGrantPerson(form: FormData) {
  const s = await requireSurface("staff");
  await act(form, async () => {
    const id = await grantId(s.funder, str(form, "code"));
    const role = str(form, "role");
    if (!role) throw new Error("Choose their role on the grant");
    await asUser(s.funder, s.user, async (c) => {
      let contact = opt(form, "contact");
      if (!contact) {
        const name = str(form, "name");
        if (!name) throw new Error("Choose someone, or give a new person's name");
        const email = opt(form, "email")?.toLowerCase() ?? null;
        const known = email ? (await c.query("select id from contacts where lower(email) = $1", [email])).rows[0] : null;
        if (known) contact = known.id;
        else {
          const [first, ...rest] = name.split(" ");
          contact = (await c.query("insert into contacts (name, first_name, last_name, email, source) values ($1, $2, $3, $4, 'manual') returning id",
            [name, first, rest.join(" ") || null, email])).rows[0].id;
          // A new person on a grant usually works for its recipient.
          const org = (await c.query("select organization_id from engagements where id = $1", [id])).rows[0]?.organization_id;
          if (org) await c.query("insert into roles (contact_id, organization_id, role, title, is_primary, start_date) values ($1, $2, 'employee', $3, true, current_date)", [contact, org, opt(form, "title")]);
        }
      }
      await c.query("insert into roles (contact_id, engagement_id, role, title, is_primary, start_date) values ($1, $2, $3, $4, $5, current_date)",
        [contact, id, role, opt(form, "title"), form.get("primary") === "on"]);
    });
    return "Added to the grant";
  });
}

export async function addAgreement(form: FormData) {
  const s = await requireSurface("staff");
  await act(form, async () => {
    const id = await grantId(s.funder, str(form, "code"));
    await asUser(s.funder, s.user, async (c) => {
      const e = (await c.query("select organization_id, coalesce(project_title, grant_code) as t from engagements where id = $1", [id])).rows[0];
      await c.query(`insert into agreements (name, type, engagement_id, organization_id, effective_date, expiration_date, key_terms, source)
                     values ($1, $2, $3, $4, $5, $6, $7, 'manual')`,
        [str(form, "name") || `${e.t} agreement`, str(form, "type") || "grant_agreement", id, e.organization_id, date(form, "effective_date"), date(form, "expiration_date"), opt(form, "key_terms")]);
    });
    return "Agreement added";
  });
}

// Record that an agreement was signed outside the system (on paper, by email, in a signing service not connected here).
// With a link to the signed copy, the copy is filed under Documents too. Once executed the database locks the agreement.
export async function signAgreement(form: FormData) {
  const s = await requireSurface("staff");
  await act(form, async () => {
    const agreement = str(form, "id"), signed = date(form, "executed_date") ?? new Date().toISOString().slice(0, 10), link = opt(form, "link");
    await asUser(s.funder, s.user, async (c) => {
      const a = (await c.query("update agreements set status = 'executed', executed_date = $2, effective_date = coalesce(effective_date, $2) where id = $1 returning name, engagement_id",
        [agreement, signed])).rows[0];
      if (!a) throw new Error("No such agreement");
      if (link) {
        const d = await c.query("insert into documents (name, type, status, link, document_date, source) values ($1, 'agreement', 'accepted', $2, $3, 'manual') returning id",
          [`${a.name} (signed)`, link, signed]);
        await c.query("insert into document_links (document_id, agreement_id) values ($1, $2)", [d.rows[0].id, agreement]);
      }
    });
    return "Agreement recorded as signed";
  });
}

export async function addPayment(form: FormData) {
  const s = await requireSurface("staff");
  await act(form, async () => {
    const id = await grantId(s.funder, str(form, "code"));
    const amt = amount(form, "amount", true)!;
    await asUser(s.funder, s.user, async (c) => {
      const e = (await c.query("select organization_id, recipient_contact_id from engagements where id = $1", [id])).rows[0];
      const n = (await c.query("select count(*) + 1 as n from disbursements where engagement_id = $1", [id])).rows[0].n;
      await c.query(`insert into disbursements (name, engagement_id, type, status, amount, original_amount, payee_id, payee_contact_id, scheduled_date, notes)
                     values ($1, $2, $3, 'planned', $4, $4, $5, $6, $7, $8)`,
        [str(form, "name") || `Payment ${n}`, id, str(form, "type") || "cash", amt, e.organization_id, e.recipient_contact_id, date(form, "scheduled_date"), opt(form, "notes")]);
    });
    return "Payment scheduled";
  });
}

export async function addReport(form: FormData) {
  const s = await requireSurface("staff");
  await act(form, async () => {
    const id = await grantId(s.funder, str(form, "code"));
    const due = date(form, "due_date");
    if (!due) throw new Error("A report needs a due date");
    await asUser(s.funder, s.user, (c) => c.query(
      `insert into reports (name, engagement_id, type, period_start_date, period_end_date, due_date, releases_disbursement_id) values ($1, $2, $3, $4, $5, $6, $7)`,
      [str(form, "name") || "Report", id, str(form, "type") || "annual", date(form, "period_start_date"), date(form, "period_end_date"), due, opt(form, "releases")]));
    return "Report added";
  });
}

export async function addMilestone(form: FormData) {
  const s = await requireSurface("staff");
  await act(form, async () => {
    const id = await grantId(s.funder, str(form, "code"));
    const name = str(form, "name");
    if (!name) throw new Error("A milestone needs a name");
    await asUser(s.funder, s.user, (c) => c.query(
      `insert into milestones (name, engagement_id, type, description, target_date, target_value, unit, releases_disbursement_id) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [name, id, str(form, "type") || "deliverable", opt(form, "description"), date(form, "target_date"), amount(form, "target_value"), opt(form, "unit"), opt(form, "releases")]));
    return "Milestone added";
  });
}

// Files live where the funder keeps them (Drive, SharePoint, Box). The record holds the link.
export async function addDocument(form: FormData) {
  const s = await requireSurface("staff");
  await act(form, async () => {
    const id = await grantId(s.funder, str(form, "code"));
    const name = str(form, "name"), link = str(form, "link");
    if (!name || !link) throw new Error("A document needs a name and a link to the file");
    await asUser(s.funder, s.user, async (c) => {
      const d = await c.query("insert into documents (name, type, status, link, document_date, expiration_date, source) values ($1, $2, 'received', $3, $4, $5, 'manual') returning id",
        [name, str(form, "type") || "other", link, date(form, "document_date"), date(form, "expiration_date")]);
      await c.query("insert into document_links (document_id, engagement_id) values ($1, $2)", [d.rows[0].id, id]);
    });
    return "Document added";
  });
}

// Ask a reviewer for an expert review. If their reviewer access does not already reach this grant, it is extended to it,
// so the review shows up on their Reviews page.
export async function assignReviewer(form: FormData) {
  const s = await requireSurface("staff");
  await act(form, async () => {
    const id = await grantId(s.funder, str(form, "code"));
    const user = str(form, "reviewer");
    if (!user) throw new Error("Choose a reviewer");
    await asUser(s.funder, s.user, async (c) => {
      const u = (await c.query("select contact_id, name from users where id = $1", [user])).rows[0];
      if (!u?.contact_id) throw new Error("That reviewer has no person record");
      const e = (await c.query("select application_program_id from engagements where id = $1", [id])).rows[0];
      const covered = (await c.query(
        `select 1 from user_access_roles where user_id = $1 and access_role = 'reviewer' and (end_date is null or end_date >= current_date)
           and ((strategic_area_id is null and application_program_id is null and engagement_id is null) or application_program_id = $2 or engagement_id = $3)`,
        [user, e.application_program_id, id])).rowCount;
      if (!covered) await c.query("insert into user_access_roles (user_id, access_role, engagement_id, start_date) values ($1, 'reviewer', $2, current_date)", [user, id]);
      const round = (await c.query("select coalesce(max(round), 1) as r from reviews where engagement_id = $1 and type = 'expert_review'", [id])).rows[0].r;
      await c.query(`insert into reviews (name, engagement_id, reviewer_id, type, round, requested_date, due_date) values ($1, $2, $3, 'expert_review', $4, current_date, $5)`,
        [`Expert review by ${u.name}`, id, u.contact_id, round, date(form, "due_date")]);
    });
    return "Reviewer assigned";
  });
}
