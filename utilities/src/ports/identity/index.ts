// Picks the identity adapter for a connection's provider.
import type { Connection } from "../connection.ts";
import type { Directory } from "./types.ts";
import { google } from "./google.ts";
import { graph } from "./graph.ts";
import { okta } from "./okta.ts";

export function directory(conn: Connection): Directory {
  const p = conn.provider.toLowerCase();
  if (p.includes("google")) return google(conn);
  if (p.includes("microsoft") || p.includes("entra") || p.includes("azure")) return graph(conn);
  if (p.includes("okta")) return okta(conn);
  throw new Error(`No identity adapter for "${conn.provider}". Use Google Workspace, Microsoft Entra ID or Okta.`);
}
