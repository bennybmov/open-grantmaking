// The mail and calendar port. Every provider adapter turns its own messages and events into these shapes, so
// capture logic never knows which provider it is talking to. Ported from crm-starter/email-pullin.

export type Party = { name: string | null; address: string };

export type MessageEnvelope = {
  provider: "gmail" | "microsoft_graph";
  mailbox: string;                // the mailbox that saw the message; one message can be seen by several
  messageId: string;              // RFC 5322 Message-ID
  threadId: string;               // the provider's thread or conversation id
  sentAt: string;                 // ISO 8601
  subject: string;
  from: Party;
  to: Party[];
  cc: Party[];
  bodyText: string;               // plain text only, truncated; HTML and attachment bytes are never kept
  attachmentNames: string[];
  headers: { listUnsubscribe: string | null; precedence: string | null; autoSubmitted: string | null };
  webLink: string | null;
};

export type CalendarEvent = {
  provider: "gmail" | "microsoft_graph";
  calendar: string;
  eventId: string;
  title: string;
  start: string;                  // ISO 8601
  cancelled: boolean;
  organizer: Party | null;
  attendees: Party[];
  description: string;
  webLink: string | null;
};

// A mailbox. `cursor` is an ISO timestamp: pull everything newer, and return the newest seen.
export interface MailSource {
  readonly mailbox: string;
  pull(cursor: string | null, limit: number): Promise<{ envelopes: MessageEnvelope[]; cursor: string | null }>;
}

// A calendar. `cursor` is an ISO timestamp of the last change seen.
export interface CalendarSource {
  readonly calendar: string;
  events(cursor: string | null, limit: number): Promise<{ events: CalendarEvent[]; cursor: string | null }>;
}

const EXCERPT_CHARS = 8000;

// Lowercase, trim and drop plus-addressing, for matching only.
export function normalizeEmail(address: string): string {
  const a = address.trim().toLowerCase();
  const at = a.lastIndexOf("@");
  if (at < 0) return a;
  return `${a.slice(0, at).split("+")[0]}@${a.slice(at + 1)}`;
}

export const domainOf = (address: string) => normalizeEmail(address).split("@")[1] ?? "";

// `"Jane Doe" <jane@example.org>, bob@example.net` into parties.
export function parseAddressList(value: string | null | undefined): Party[] {
  if (!value) return [];
  return value.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((p) => p.trim()).filter(Boolean).map((p) => {
    const m = p.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
    return m ? { name: m[1].trim() || null, address: m[2].trim() } : { name: null, address: p };
  });
}

export function excerpt(text: string): string {
  const clean = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return clean.length > EXCERPT_CHARS ? clean.slice(0, EXCERPT_CHARS) : clean;
}

export const stripHtml = (html: string) =>
  html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n\n")
      .replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
