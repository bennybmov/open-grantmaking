// People Profiles: keeps people current from their own email signatures. Reads captured email Activities, finds the
// sender's signature, and proposes phone and LinkedIn changes on the contact as a pending Finding. A title is reported
// in the finding for a person to put on the right Role, because titles live on Roles, not on Contacts.
import { createHash } from "node:crypto";
import { type Db, actor, all, asActor } from "../lib/db.ts";
import { record } from "../lib/findings.ts";
import { MARK } from "./email-capture.ts";

// The parts of a thread's summary this person wrote; a summary without message marks is taken whole.
export function ownBlocks(summary: string, emails: string[]): string[] {
  if (!summary.includes(MARK)) return [summary];
  const want = emails.map((e) => e.toLowerCase());
  return summary.split(new RegExp(`^(?=${MARK} )`, "m")).filter((b) => {
    const m = b.match(/^--- From .*?<([^>]+)>/);
    return m && want.includes(m[1].toLowerCase());
  }).map((b) => b.replace(/^.*\n/, ""));
}

const SIGN_OFF = /^(best|best regards|regards|kind regards|warm regards|warmly|thanks|thank you|many thanks|cheers|sincerely|all the best|--|—)[,!.]?\s*$/i;
const PHONE = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?:\s*(?:x|ext\.?)\s*\d+)?/;
const LINKEDIN = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[A-Za-z0-9_-]+\/?/i;

export type Signature = { title: string | null; phone: string | null; linkedin: string | null };

// The block after the last sign-off line (or the last 8 lines), and the line after the sender's name is the title.
export function parseSignature(text: string, name: string): Signature {
  const lines = text.split("\n").map((l) => l.trim());
  const quoted = lines.findIndex((l) => /^>|^On .+ wrote:$|^-----Original Message-----$|^From: /.test(l));
  const body = quoted >= 0 ? lines.slice(0, quoted) : lines;
  let start = -1;
  body.forEach((l, i) => { if (SIGN_OFF.test(l)) start = i; });
  const block = (start >= 0 ? body.slice(start + 1) : body.slice(-8)).filter(Boolean).slice(0, 10);
  const phone = block.map((l) => l.match(PHONE)?.[0]).find(Boolean) ?? null;
  const li = block.map((l) => l.match(LINKEDIN)?.[0]).find(Boolean) ?? null;
  const first = name.split(" ")[0].toLowerCase();
  const nameAt = block.findIndex((l) => l.toLowerCase().startsWith(first));
  const next = nameAt >= 0 ? block[nameAt + 1] : null;
  const title = next && !PHONE.test(next) && !LINKEDIN.test(next) && !/@|https?:/.test(next) && next.length <= 80 ? next : null;
  return { title, phone, linkedin: li ? `https://www.${li.replace(/^(https?:\/\/)?(www\.)?/i, "").replace(/\/$/, "")}` : null };
}

const digits = (s: string | null) => (s ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");

export async function signatures(c: Db) {
  const svc = await actor(c, "People Profiles");
  // The latest captured email from each outside person, with what we hold on them now.
  const rows = await all(c,
    `select distinct on (ct.id) ct.id, ct.name, ct.email, ct.other_emails, ct.phone, ct.linkedin, a.summary, a.activity_date,
            (select r.title from roles r where r.contact_id = ct.id and r.role = 'employee' and (r.end_date is null or r.end_date >= current_date)
             order by r.is_primary desc limit 1) as title
     from activities a join activity_links l on l.activity_id = a.id and l.party_role = 'sender' join contacts ct on ct.id = l.contact_id
     where a.type = 'email' and a.source = 'email_capture' and a.summary is not null
       and not exists (select 1 from contact_summary s where s.id = ct.id and s.relationship in ('Staff', 'Board'))
     order by ct.id, a.activity_date desc`);
  const out = { read: rows.length, proposed: 0 };
  await asActor(c, svc, async () => {
    for (const r of rows) {
      const own = ownBlocks(r.summary, [r.email, ...(r.other_emails ?? [])].filter(Boolean));
      if (!own.length) continue;
      const sig = parseSignature(own[0], r.name);
      const changes: Record<string, string> = {};
      if (sig.phone && digits(sig.phone) !== digits(r.phone)) changes.phone = sig.phone;
      if (sig.linkedin && sig.linkedin.toLowerCase() !== (r.linkedin ?? "").toLowerCase().replace(/\/$/, "")) changes.linkedin = sig.linkedin;
      const newTitle = sig.title && sig.title !== r.title ? sig.title : null;
      if (!Object.keys(changes).length && !newTitle) continue;
      // Keyed on what was found, so the same signature never raises the same finding twice.
      const h = createHash("sha256").update(JSON.stringify([changes, newTitle])).digest("hex").slice(0, 12);
      await record(c, { key: `signature:${r.id}:${h}`, name: `Signature update for ${r.name}`, source: "email_signature", kind: "profile",
        status: "pending", contactId: r.id, fetched: r.activity_date, changes: Object.keys(changes).length ? changes : null,
        summary: `From ${r.name}'s email of ${r.activity_date}.${newTitle ? ` Signature title: "${newTitle}" (currently ${r.title ? `"${r.title}"` : "none"}); update it on their Role.` : ""}`,
        payload: { signature: sig } });
      out.proposed++;
    }
  });
  return out;
}
