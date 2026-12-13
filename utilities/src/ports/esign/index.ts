// Picks the e-signature adapter for a provider name (as stored on a connection or in an agreement's machine key).
import type { Connection } from "../connection.ts";
import type { EsignAdapter } from "./types.ts";
import { docusign } from "./docusign.ts";
import { dropboxSign } from "./dropbox-sign.ts";

export const providerKey = (provider: string) => provider.toLowerCase().replace(/[^a-z0-9]/g, "");

export function esignAdapter(conn: Connection): EsignAdapter {
  const p = providerKey(conn.provider);
  if (p === "docusign") return docusign(conn);
  if (p === "dropboxsign" || p === "hellosign") return dropboxSign(conn);
  throw new Error(`No e-signature adapter for "${conn.provider}". Use DocuSign or Dropbox Sign.`);
}
