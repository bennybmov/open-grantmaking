// Google Workspace: Gmail API v1 for mail, Google Calendar API v3 for meetings.
// Live: a bearer token with gmail.readonly and calendar.readonly scopes for each mailbox (a service account with
// domain-wide delegation, or one user's OAuth token), from secret CONNECTION_<KEY>_TOKEN.
// Fixture mode (FIXTURES=<dir>): reads gmail-messages.json and gcal-events.json, keyed by mailbox.
import { api, fixture } from "../connection.ts";
import { excerpt, parseAddressList, stripHtml, type CalendarEvent, type CalendarSource, type MailSource, type MessageEnvelope } from "./types.ts";

type Header = { name: string; value: string };
type Part = { mimeType: string; filename?: string; body?: { data?: string }; parts?: Part[]; headers?: Header[] };
type GmailMessage = { id: string; threadId: string; internalDate: string; payload: Part };

const GMAIL = "https://gmail.googleapis.com/gmail/v1/users";
const GCAL = "https://www.googleapis.com/calendar/v3/calendars";
const b64url = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");

function walk(p: Part, out: { text: string[]; html: string[]; files: string[] }) {
  if (p.filename) out.files.push(p.filename);
  else if (p.mimeType === "text/plain" && p.body?.data) out.text.push(b64url(p.body.data));
  else if (p.mimeType === "text/html" && p.body?.data) out.html.push(b64url(p.body.data));
  for (const q of p.parts ?? []) walk(q, out);
}

function envelope(mailbox: string, m: GmailMessage): MessageEnvelope {
  const h = (n: string) => m.payload.headers?.find((x) => x.name.toLowerCase() === n.toLowerCase())?.value ?? null;
  const parts = { text: [] as string[], html: [] as string[], files: [] as string[] };
  walk(m.payload, parts);
  return {
    provider: "gmail", mailbox, messageId: h("Message-ID") ?? `gmail:${m.id}`, threadId: `gmail:${m.threadId}`,
    sentAt: new Date(Number(m.internalDate)).toISOString(), subject: h("Subject") ?? "",
    from: parseAddressList(h("From"))[0] ?? { name: null, address: "" }, to: parseAddressList(h("To")), cc: parseAddressList(h("Cc")),
    bodyText: excerpt(parts.text.length ? parts.text.join("\n") : stripHtml(parts.html.join("\n"))), attachmentNames: parts.files,
    headers: { listUnsubscribe: h("List-Unsubscribe"), precedence: h("Precedence"), autoSubmitted: h("Auto-Submitted") },
    webLink: `https://mail.google.com/mail/u/${encodeURIComponent(mailbox)}/#all/${m.id}`,
  };
}

export class GmailSource implements MailSource, CalendarSource {
  readonly mailbox: string;
  private token: () => string;
  constructor(mailbox: string, token: () => string) { this.mailbox = mailbox; this.token = token; }
  get calendar() { return this.mailbox; }

  async pull(cursor: string | null, limit: number) {
    const sinceMs = cursor ? new Date(cursor).getTime() : Date.now() - 86_400_000;
    let messages: GmailMessage[];
    const fx = fixture<Record<string, GmailMessage[]>>("gmail-messages.json");
    if (fx) messages = (fx[this.mailbox] ?? []).filter((m) => Number(m.internalDate) > sinceMs).slice(0, limit);
    else {
      const q = encodeURIComponent(`after:${Math.floor(sinceMs / 1000)} -in:spam -in:trash`);
      const list = await api<{ messages?: { id: string }[] }>(`${GMAIL}/${encodeURIComponent(this.mailbox)}/messages?q=${q}&maxResults=${limit}`, this.token());
      messages = [];
      for (const { id } of list.messages ?? [])
        messages.push(await api<GmailMessage>(`${GMAIL}/${encodeURIComponent(this.mailbox)}/messages/${id}?format=full`, this.token()));
    }
    const envelopes = messages.map((m) => envelope(this.mailbox, m)).sort((a, b) => a.sentAt.localeCompare(b.sentAt));
    return { envelopes, cursor: envelopes.at(-1)?.sentAt ?? cursor };
  }

  async events(cursor: string | null, limit: number) {
    type GEvent = { id: string; status: string; summary?: string; description?: string; htmlLink?: string; updated: string;
                    start: { dateTime?: string; date?: string }; organizer?: { email: string; displayName?: string };
                    attendees?: { email: string; displayName?: string; responseStatus?: string }[] };
    let items: GEvent[];
    const fx = fixture<Record<string, GEvent[]>>("gcal-events.json");
    if (fx) items = (fx[this.calendar] ?? []).filter((e) => !cursor || e.updated > cursor).slice(0, limit);
    else {
      const qs = new URLSearchParams({ singleEvents: "true", maxResults: String(limit), showDeleted: "true",
                                       ...(cursor ? { updatedMin: cursor } : { timeMin: new Date(Date.now() - 30 * 86_400_000).toISOString() }) });
      items = (await api<{ items?: GEvent[] }>(`${GCAL}/${encodeURIComponent(this.calendar)}/events?${qs}`, this.token())).items ?? [];
    }
    const events: CalendarEvent[] = items.map((e) => ({
      provider: "gmail", calendar: this.calendar, eventId: `gcal:${e.id}`, title: e.summary ?? "(no title)",
      start: e.start.dateTime ?? `${e.start.date}T00:00:00Z`, cancelled: e.status === "cancelled",
      organizer: e.organizer ? { name: e.organizer.displayName ?? null, address: e.organizer.email } : null,
      attendees: (e.attendees ?? []).filter((a) => a.responseStatus !== "declined").map((a) => ({ name: a.displayName ?? null, address: a.email })),
      description: excerpt(stripHtml(e.description ?? "")), webLink: e.htmlLink ?? null }));
    const last = items.map((e) => e.updated).sort().at(-1);
    return { events, cursor: last ? new Date(last).toISOString() : cursor };
  }
}
