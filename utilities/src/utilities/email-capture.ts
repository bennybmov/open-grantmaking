// Email and Calendar Capture: logs relationship email and meetings against the right people, organizations and grants.
// One Activity per email thread (Type Email) and per meeting (Type Meeting), linked to everyone involved.
// Bulk, automated and internal-only mail is skipped. Mail with no known outside party is held, and each unknown
// outside sender becomes a pending Finding proposing a new contact. Organizations are never created here.
import { type Actor, type Db, all, asActor, one } from "../lib/db.ts";
import { record } from "../lib/findings.ts";
import { type Connection, connection } from "../ports/connection.ts";
import { sourceFor } from "../ports/mail/index.ts";
import { classify, isExternal, participants, type FilterConfig } from "../ports/mail/filter.ts";
import { domainOf, normalizeEmail, type MessageEnvelope, type Party } from "../ports/mail/types.ts";

// Marks the start of each message inside a thread Activity's summary.
export const MARK = "--- From";

type Known = { contacts: Map<string, string>; orgsByDomain: Map<string, string[]> };

async function serviceActor(c: Db, conn: Connection): Promise<Actor> {
  const u = await one(c, "select id, name from users where id = $1 and status = 'active'", [conn.serviceUserId]);
  if (!u) throw new Error(`Connection ${conn.key} has no active service account`);
  return { userId: u.id, name: u.name };
}

async function filterConfig(c: Db, conn: Connection): Promise<FilterConfig> {
  const own = await all<{ d: string }>(c, "select distinct lower(unnest(domains)) as d from organizations where is_own_entity");
  return { internalDomains: [...own.map((r) => r.d), ...(conn.settings.internal_domains ?? [])],
           suppressDomains: conn.settings.suppress_domains ?? [], suppressAddresses: conn.settings.suppress_addresses ?? [] };
}

// Every known address (email and other emails) and every organization domain, loaded once per run.
async function known(c: Db): Promise<Known> {
  const contacts = new Map<string, string>();
  for (const r of await all(c, "select id, email, other_emails from contacts"))
    for (const e of [r.email, ...(r.other_emails ?? [])]) if (e) contacts.set(normalizeEmail(e), r.id);
  const orgsByDomain = new Map<string, string[]>();
  for (const r of await all(c, "select id, lower(unnest(domains)) as d from organizations where not is_own_entity"))
    orgsByDomain.set(r.d, [...(orgsByDomain.get(r.d) ?? []), r.id]);
  return { contacts, orgsByDomain };
}

// The open engagement a contact works on, when there is exactly one; with several, linking would be a guess.
async function onlyOpenEngagement(c: Db, contactId: string): Promise<string | null> {
  const rows = await all(c,
    `select distinct e.id from engagements e join option so on so.list = 'engagements.stage' and so.value = e.stage
     left join roles r on r.engagement_id = e.id and r.contact_id = $1 and (r.end_date is null or r.end_date >= current_date)
     where so.anchor not in ('declined', 'complete') and (r.id is not null or e.recipient_contact_id = $1)`, [contactId]);
  return rows.length === 1 ? rows[0].id : null;
}

async function saveCursor(c: Db, conn: Connection, field: "cursors" | "calendar_cursors", box: string, cursor: string | null) {
  if (!cursor) return;
  await c.query(`update connection set settings = jsonb_set(coalesce(settings, '{}'), array[$2, $3], to_jsonb($4::text), true) where key = $1`,
                [conn.key, field, box, cursor]);
  conn.settings[field] = { ...(conn.settings[field] ?? {}), [box]: cursor };
}

// Links for one set of parties: contacts by role, their organizations by domain, and a single open engagement.
async function linkParties(c: Db, activityId: string, roles: [Party, string][], k: Known, cfg: FilterConfig) {
  const contacts = new Map<string, string>(), orgs = new Set<string>(), engagements = new Set<string>();
  for (const [p, role] of roles) {
    const a = normalizeEmail(p.address);
    const cid = k.contacts.get(a);
    if (cid && !contacts.has(cid)) contacts.set(cid, role);
    if (isExternal(a, cfg)) for (const o of k.orgsByDomain.get(domainOf(a)) ?? []) orgs.add(o);
    if (cid && isExternal(a, cfg)) { const e = await onlyOpenEngagement(c, cid); if (e) engagements.add(e); }
  }
  for (const [cid, role] of contacts)
    await c.query(`insert into activity_links (activity_id, contact_id, party_role) select $1, $2, $3
                   where not exists (select 1 from activity_links where activity_id = $1 and contact_id = $2)`, [activityId, cid, role]);
  for (const o of orgs)
    await c.query(`insert into activity_links (activity_id, organization_id) select $1, $2
                   where not exists (select 1 from activity_links where activity_id = $1 and organization_id = $2)`, [activityId, o]);
  for (const e of engagements)
    await c.query(`insert into activity_links (activity_id, engagement_id) select $1, $2
                   where not exists (select 1 from activity_links where activity_id = $1 and engagement_id = $2)`, [activityId, e]);
}

async function unknownSender(c: Db, p: Party, k: Known, subject: string, mailbox: string) {
  const a = normalizeEmail(p.address);
  const org = k.orgsByDomain.get(domainOf(a))?.[0] ?? null;
  await record(c, { key: `unknown_sender:${a}`, name: `Email from ${a}, not in the CRM`, source: "email_capture", kind: "unknown_sender",
    status: "pending", organizationId: org,
    summary: `${p.name ?? a} wrote to ${mailbox}: "${subject}". Accept to add them as a contact${org ? " at the matching organization" : ""}.`,
    changes: { _create_contact: { name: p.name ?? a.split("@")[0], email: a, ...(org ? { organization_id: org } : {}) } } });
}

export async function captureMail(c: Db, limit = 100) {
  const conn = await connection(c, "email");
  const svc = await serviceActor(c, conn);
  const cfg = await filterConfig(c, conn);
  const k = await known(c);
  const out = { threads: 0, messages: 0, held: 0, unknown_senders: 0, skipped: {} as Record<string, number> };
  for (const mailbox of conn.settings.mailboxes ?? []) {
    const src = sourceFor(conn, mailbox);
    const { envelopes, cursor } = await src.pull(conn.settings.cursors?.[mailbox] ?? null, limit);
    const kept: MessageEnvelope[] = [];
    for (const e of envelopes) {
      const v = classify(e, cfg);
      if (v.keep) kept.push(e); else out.skipped[v.reason] = (out.skipped[v.reason] ?? 0) + 1;
    }
    await asActor(c, svc, async () => {
      // Group by thread: one Activity per thread, dated by its latest message, summarised by that message's excerpt.
      const threads = new Map<string, MessageEnvelope[]>();
      for (const e of kept) threads.set(e.threadId, [...(threads.get(e.threadId) ?? []), e]);
      for (const [threadId, msgs] of threads) {
        const latest = msgs.sort((a, b) => a.sentAt.localeCompare(b.sentAt)).at(-1)!;
        const outside = [...new Set(msgs.flatMap((m) => participants(m)).filter((a) => isExternal(a, cfg)))];
        const anyKnown = outside.some((a) => k.contacts.has(a) || k.orgsByDomain.has(domainOf(a)));
        for (const m of msgs)
          if (isExternal(m.from.address, cfg) && !k.contacts.has(normalizeEmail(m.from.address))) { await unknownSender(c, m.from, k, m.subject, mailbox); out.unknown_senders++; }
        if (!anyKnown) { out.held++; continue; }
        // The thread's conversation, newest first, one marked block per message. A later run adds its new messages on top.
        const blocks = [...msgs].reverse().map((m) => `${MARK} ${m.from.name ?? m.from.address} <${normalizeEmail(m.from.address)}> on ${m.sentAt.slice(0, 10)} [${m.messageId}]\n${m.bodyText}`).join("\n\n");
        const a = await one<{ id: string }>(c,
          `insert into activities (name, type, activity_date, summary, source, external_link, external_key)
           values ($1, 'email', $2, left($3, 8000), 'email_capture', $4, $5)
           on conflict (external_key) where external_key is not null do update set
             name = excluded.name, external_link = excluded.external_link,
             summary = case when position(split_part(split_part(excluded.summary, '[', 2), ']', 1) in coalesce(activities.summary, '')) > 0 then activities.summary
                            else left(excluded.summary || E'\\n\\n' || coalesce(activities.summary, ''), 8000) end,
             activity_date = greatest(activities.activity_date, excluded.activity_date)
           returning id`,
          [latest.subject || "(no subject)", latest.sentAt.slice(0, 10), blocks, latest.webLink, `email:${threadId}`]);
        const roles: [Party, string][] = msgs.flatMap((m) => [[m.from, "sender"] as [Party, string], ...[...m.to, ...m.cc].map((p) => [p, "recipient"] as [Party, string])]);
        await linkParties(c, a!.id, roles, k, cfg);
        out.threads++; out.messages += msgs.length;
      }
      await saveCursor(c, conn, "cursors", mailbox, cursor);
    });
  }
  return out;
}

export async function captureCalendar(c: Db, limit = 250) {
  const conn = await connection(c, "email");
  const svc = await serviceActor(c, conn);
  const cfg = await filterConfig(c, conn);
  const k = await known(c);
  const today = new Date().toISOString().slice(0, 10);
  const out = { meetings: 0, skipped: {} as Record<string, number> };
  for (const cal of conn.settings.calendars ?? conn.settings.mailboxes ?? []) {
    const src = sourceFor(conn, cal);
    const { events, cursor } = await src.events(conn.settings.calendar_cursors?.[cal] ?? null, limit);
    await asActor(c, svc, async () => {
      for (const e of events) {
        const people = [...(e.organizer ? [e.organizer] : []), ...e.attendees];
        const outside = people.map((p) => normalizeEmail(p.address)).filter((a) => isExternal(a, cfg));
        const skip = e.cancelled ? "cancelled" : !outside.length ? "internal only" :
          !outside.some((a) => k.contacts.has(a) || k.orgsByDomain.has(domainOf(a))) ? "no known outside attendee" : null;
        if (skip) { out.skipped[skip] = (out.skipped[skip] ?? 0) + 1; continue; }
        // A meeting that has happened is done (Activity Date); one still to come is owed (Due Date).
        const day = e.start.slice(0, 10), past = day <= today;
        const a = await one<{ id: string }>(c,
          `insert into activities (name, type, activity_date, due_date, summary, source, external_link, external_key)
           values ($1, 'meeting', $2, $3, $4, 'calendar_capture', $5, $6)
           on conflict (external_key) where external_key is not null do update set name = excluded.name, summary = excluded.summary,
             activity_date = excluded.activity_date, due_date = excluded.due_date
           returning id`,
          [e.title, past ? day : null, past ? null : day, e.description || null, e.webLink, `calendar:${e.eventId}`]);
        await linkParties(c, a!.id, people.map((p) => [p, "attendee"] as [Party, string]), k, cfg);
        out.meetings++;
      }
      await saveCursor(c, conn, "calendar_cursors", cal, cursor);
    });
  }
  return out;
}
