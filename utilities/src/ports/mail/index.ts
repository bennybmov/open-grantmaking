// Picks the adapter for an email connection by its provider name.
import { type Connection, secret } from "../connection.ts";
import { GmailSource } from "./gmail.ts";
import { GraphSource } from "./microsoft-graph.ts";
import type { CalendarSource, MailSource } from "./types.ts";

export function sourceFor(conn: Connection, mailbox: string): MailSource & CalendarSource {
  const token = () => (process.env.FIXTURES ? "fixture" : secret(conn, "token"));
  const p = conn.provider.toLowerCase();
  if (p.includes("gmail") || p.includes("google")) return new GmailSource(mailbox, token);
  if (p.includes("microsoft") || p.includes("outlook") || p.includes("365") || p.includes("graph")) return new GraphSource(mailbox, token);
  throw new Error(`No mail adapter for provider "${conn.provider}". Use Gmail or Microsoft 365.`);
}
