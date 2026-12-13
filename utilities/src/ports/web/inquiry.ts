// Website Inquiries: turns an inquiry from the funder's website into a contact, an Idea-stage engagement for staff to
// pick up, the inquiry itself as a Form Response, and a message Activity. Acts as the "Website Inquiries" service account.
// The organization is linked only when it already exists; otherwise a pending Finding asks a person to add it, and
// the engagement's recipient is the person until then.
// Connection row: kind "web_forms", settings {strategic_area_name, form_key}. The `serve` command takes JSON posts.
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { type Actor, type Db, asActor, one } from "../../lib/db.ts";
import { record } from "../../lib/findings.ts";
import { connection } from "../connection.ts";

export type Inquiry = { name: string; email: string; organization?: string; website?: string; message: string; [honeypot: string]: unknown };
export type Result = { ok: true; grantCode: string; contact: "matched" | "created"; organization: "matched" | "proposed" | "none" } | { ok: false; error: string };

// Reject junk before it touches the database: required fields, sane lengths, a real email, the honeypot, link spam.
export function validate(p: any): string | null {
  if (!p || typeof p !== "object") return "Send a JSON object.";
  const s = (k: string) => (typeof p[k] === "string" ? p[k].trim() : "");
  if (p.company_url_confirm) return "Rejected.";
  if (s("name").length < 2 || s("name").length > 120) return "Name must be 2 to 120 characters.";
  if (!/^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(s("email")) || s("email").length > 200) return "Enter a valid email address.";
  if (s("message").length < 20 || s("message").length > 5000) return "Message must be 20 to 5,000 characters.";
  if ((s("message").match(/https?:\/\//g) ?? []).length > 3) return "Too many links in the message.";
  if (s("organization").length > 200) return "Organization name is too long.";
  if (s("website") && !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(s("website"))) return "Website must start with http:// or https://.";
  return null;
}

const domain = (url?: string) => { try { return url ? new URL(url).hostname.replace(/^www\./, "").toLowerCase() : null; } catch { return null; } };

async function listValue(c: Db, list: string, preferred: string[], fallback: string) {
  for (const v of preferred) if (await one(c, "select 1 from option where list = $1 and value = $2 and is_active", [list, v])) return v;
  return fallback;
}

export async function handle(c: Db, payload: unknown): Promise<Result> {
  const err = validate(payload);
  if (err) return { ok: false, error: err };
  const p = payload as Inquiry;
  const conn = await connection(c, "web_forms");
  const programName = conn.settings.strategic_area_name;
  const program = await one(c, "select id from strategic_areas where lower(name) = lower($1) and status = 'active'", [programName]);
  if (!program) throw new Error(`Connection ${conn.key}: settings.strategic_area_name "${programName}" is not an active program`);
  const u = await one(c, "select id, name from users where id = $1 and status = 'active'", [conn.serviceUserId]);
  if (!u) throw new Error(`Connection ${conn.key} has no active service account`);
  const svc: Actor = { userId: u.id, name: u.name };
  const email = p.email.trim().toLowerCase(), name = p.name.trim(), message = p.message.trim();
  const orgName = p.organization?.trim() || null, site = p.website?.trim() || null, d = domain(site ?? undefined);
  const key = createHash("sha256").update(`${email}\n${message}`).digest("hex").slice(0, 16);

  return asActor(c, svc, async () => {
    // The same inquiry posted twice is one inquiry.
    const dup = await one(c, `select e.grant_code from form_responses f join engagements e on e.id = f.engagement_id where f.external_key = $1`, [`form:web:${key}`]);
    if (dup) return { ok: true, grantCode: dup.grant_code, contact: "matched", organization: "none" } as Result;
    let contact = await one(c, "select id from contacts where lower(email) = $1 or $1 = any (select lower(x) from unnest(other_emails) x) limit 1", [email]);
    const contactState = contact ? "matched" : "created";
    if (!contact) contact = await one(c, "insert into contacts (name, first_name, last_name, email, source) values ($1, $2, $3, $4, $5) returning id",
      [name, name.split(" ")[0], name.split(" ").slice(1).join(" ") || null, email, await listValue(c, "contacts.source", ["website", "web_form"], "application")]);
    const org = await one(c,
      `select id from organizations where not is_own_entity and ((($1::text) is not null and (lower(name) = lower($1) or lower(legal_name) = lower($1)))
                                                        or (($2::text) is not null and lower($2) = any (select lower(x) from unnest(domains) x))) limit 1`, [orgName, d]);
    if (org) await c.query(`insert into roles (contact_id, organization_id, role) select $1, $2, 'employee'
                            where not exists (select 1 from roles where contact_id = $1 and organization_id = $2)`, [contact!.id, org.id]);
    const e = await one(c,
      `insert into engagements (project_title, purpose, stage, organization_id, recipient_contact_id, strategic_area_id, source, external_key)
       values ($1, $2, 'idea', $3, $4, $5, 'website', $6) returning id, grant_code`,
      [`Website inquiry from ${orgName ?? name}`, message, org?.id ?? null, org ? null : contact!.id, program.id, `engagement:web:${key}`]);
    await c.query("insert into roles (contact_id, engagement_id, role, is_primary) values ($1, $2, 'primary_contact', true)", [contact!.id, e!.id]);
    await c.query(
      `insert into form_responses (name, engagement_id, purpose, form_key, status, submitted_by_id, submitted_date, answers, external_key)
       values ($1, $2, 'letter_of_inquiry', $3, 'submitted', $4, current_date, $5, $6)`,
      [`Website inquiry from ${name}`, e!.id, conn.settings.form_key ?? "website-inquiry", contact!.id,
       JSON.stringify({ name, email, organization: orgName, website: site, message }), `form:web:${key}`]);
    const a = await one(c,
      `insert into activities (name, type, activity_date, status, channel, summary, source, external_key)
       values ($1, 'message', current_date, 'delivered', 'portal', $2, $3, $4) returning id`,
      [`Website inquiry from ${name}`, message, await listValue(c, "activities.source", ["website", "web_form"], "portal"), `web:${key}`]);
    await c.query("insert into activity_links (activity_id, contact_id, party_role) values ($1, $2, 'sender')", [a!.id, contact!.id]);
    await c.query("insert into activity_links (activity_id, engagement_id) values ($1, $2)", [a!.id, e!.id]);
    if (org) await c.query("insert into activity_links (activity_id, organization_id) values ($1, $2)", [a!.id, org.id]);
    else if (orgName) await record(c, { key: `web_org:${(d ?? orgName).toLowerCase()}`, name: `New organization from a website inquiry: ${orgName}`,
      source: "website", kind: "new_organization", status: "pending", contactId: contact!.id, engagementId: e!.id,
      summary: `${name} wrote on behalf of ${orgName}${site ? ` (${site})` : ""}, which is not in the CRM. Accepting adds the organization and makes it the recipient of ${e!.grant_code}.`,
      changes: { _create_organization: { name: orgName, website: site || null, domains: d ? [d] : [] } },
      payload: { organization: { name: orgName, website: site, domains: d ? [d] : [] } } });
    return { ok: true, grantCode: e!.grant_code, contact: contactState, organization: org ? "matched" : orgName ? "proposed" : "none" } as Result;
  });
}

// A small JSON endpoint: POST /inquiry. Answers 201 with the grant code, 400 with the reason.
export function serve(c: Db, port: number) {
  const server = createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== "/inquiry") { res.writeHead(404).end(); return; }
    let body = "";
    for await (const chunk of req) { body += chunk; if (body.length > 20_000) { res.writeHead(413).end(); return; } }
    try {
      const r = await handle(c, JSON.parse(body));
      res.writeHead(r.ok ? 201 : 400, { "content-type": "application/json" }).end(JSON.stringify(r));
    } catch (e: any) {
      res.writeHead(e instanceof SyntaxError ? 400 : 500, { "content-type": "application/json" }).end(JSON.stringify({ ok: false, error: e instanceof SyntaxError ? "Send valid JSON." : "Something went wrong." }));
    }
  });
  // Runs until the process stops, keeping the database connection open while it listens.
  return new Promise<string>((resolve) => {
    server.listen(port, () => console.log(`Listening for inquiries on http://localhost:${port}/inquiry`));
    server.on("close", () => resolve("Stopped"));
    process.once("SIGINT", () => server.close());
    process.once("SIGTERM", () => server.close());
  });
}
