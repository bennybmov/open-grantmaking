// Microsoft 365: Microsoft Graph v1.0 for mail and calendar.
// Live: an app-only bearer token (client credentials, scope https://graph.microsoft.com/.default) for an Entra app
// granted Mail.Read and Calendars.Read, limited to the captured mailboxes by an Exchange application access policy;
// from secret CONNECTION_<KEY>_TOKEN.
// Fixture mode (FIXTURES=<dir>): reads graph-messages.json and graph-events.json, keyed by mailbox.
import { api, fixture } from "../connection.ts";
import { excerpt, stripHtml, type CalendarEvent, type CalendarSource, type MailSource, type MessageEnvelope, type Party } from "./types.ts";

type Addr = { emailAddress: { name?: string; address: string } };
type GraphMessage = { id: string; internetMessageId: string; conversationId: string; sentDateTime: string; receivedDateTime: string;
  subject: string | null; from?: Addr; toRecipients: Addr[]; ccRecipients: Addr[]; body: { contentType: string; content: string };
  hasAttachments: boolean; webLink: string; internetMessageHeaders?: { name: string; value: string }[] };
type GraphEvent = { id: string; subject: string | null; isCancelled: boolean; lastModifiedDateTime: string; webLink?: string;
  start: { dateTime: string; timeZone: string }; organizer?: Addr; bodyPreview?: string;
  attendees?: (Addr & { status?: { response?: string } })[] };

const GRAPH = "https://graph.microsoft.com/v1.0/users";
const party = (a?: Addr): Party => ({ name: a?.emailAddress.name ?? null, address: a?.emailAddress.address ?? "" });

export class GraphSource implements MailSource, CalendarSource {
  readonly mailbox: string;
  private token: () => string;
  constructor(mailbox: string, token: () => string) { this.mailbox = mailbox; this.token = token; }
  get calendar() { return this.mailbox; }

  async pull(cursor: string | null, limit: number) {
    const since = cursor ?? new Date(Date.now() - 86_400_000).toISOString();
    let msgs: GraphMessage[];
    const fx = fixture<Record<string, { value: GraphMessage[] }>>("graph-messages.json");
    if (fx) msgs = (fx[this.mailbox]?.value ?? []).filter((m) => m.receivedDateTime > since).slice(0, limit);
    else {
      const select = "id,internetMessageId,conversationId,sentDateTime,receivedDateTime,subject,from,toRecipients,ccRecipients,body,hasAttachments,webLink,internetMessageHeaders";
      msgs = (await api<{ value: GraphMessage[] }>(
        `${GRAPH}/${encodeURIComponent(this.mailbox)}/messages?$filter=receivedDateTime gt ${since}&$orderby=receivedDateTime asc&$top=${limit}&$select=${select}`,
        this.token(), { headers: { Prefer: 'outlook.body-content-type="text"' } })).value;
    }
    const envelopes: MessageEnvelope[] = [];
    for (const m of msgs) {
      const h = (n: string) => m.internetMessageHeaders?.find((x) => x.name.toLowerCase() === n.toLowerCase())?.value ?? null;
      let attachmentNames: string[] = [];
      if (m.hasAttachments && !fixture("graph-messages.json"))
        attachmentNames = (await api<{ value: { name: string }[] }>(`${GRAPH}/${encodeURIComponent(this.mailbox)}/messages/${m.id}/attachments?$select=name`, this.token())).value.map((a) => a.name);
      envelopes.push({
        provider: "microsoft_graph", mailbox: this.mailbox, messageId: m.internetMessageId, threadId: `graph:${m.conversationId}`,
        sentAt: m.sentDateTime, subject: m.subject ?? "", from: party(m.from), to: m.toRecipients.map(party), cc: m.ccRecipients.map(party),
        bodyText: excerpt(m.body.contentType === "html" ? stripHtml(m.body.content) : m.body.content), attachmentNames,
        headers: { listUnsubscribe: h("List-Unsubscribe"), precedence: h("Precedence"), autoSubmitted: h("Auto-Submitted") }, webLink: m.webLink });
    }
    const newest = msgs.map((m) => m.receivedDateTime).sort().at(-1);
    return { envelopes, cursor: newest ? new Date(newest).toISOString() : cursor };
  }

  async events(cursor: string | null, limit: number) {
    let items: GraphEvent[];
    const fx = fixture<Record<string, { value: GraphEvent[] }>>("graph-events.json");
    if (fx) items = (fx[this.calendar]?.value ?? []).filter((e) => !cursor || e.lastModifiedDateTime > cursor).slice(0, limit);
    else {
      const from = new Date(Date.now() - 30 * 86_400_000).toISOString(), to = new Date(Date.now() + 90 * 86_400_000).toISOString();
      items = (await api<{ value: GraphEvent[] }>(
        `${GRAPH}/${encodeURIComponent(this.calendar)}/calendarView?startDateTime=${from}&endDateTime=${to}&$top=${limit}` +
        `&$select=id,subject,isCancelled,lastModifiedDateTime,webLink,start,organizer,attendees,bodyPreview`, this.token())).value
        .filter((e) => !cursor || e.lastModifiedDateTime > cursor);
    }
    const events: CalendarEvent[] = items.map((e) => ({
      provider: "microsoft_graph", calendar: this.calendar, eventId: `graph:${e.id}`, title: e.subject ?? "(no title)",
      start: e.start.timeZone === "UTC" && !e.start.dateTime.endsWith("Z") ? `${e.start.dateTime.replace(/\.\d+$/, "")}Z` : e.start.dateTime,
      cancelled: e.isCancelled, organizer: e.organizer ? party(e.organizer) : null,
      attendees: (e.attendees ?? []).filter((a) => a.status?.response !== "declined").map(party),
      description: excerpt(e.bodyPreview ?? ""), webLink: e.webLink ?? null }));
    const last = items.map((e) => e.lastModifiedDateTime).sort().at(-1);
    return { events, cursor: last ? new Date(last).toISOString() : cursor };
  }
}
