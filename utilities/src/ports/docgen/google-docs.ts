// Google Docs: copies the funder's template document, then replaces every {{placeholder}} in the copy.
//   POST https://www.googleapis.com/drive/v3/files/{templateId}/copy
//   POST https://docs.googleapis.com/v1/documents/{documentId}:batchUpdate   (replaceAllText)
// Google Docs templates use flat placeholders; lists arrive pre-written as {{payments_text}}, {{reports_text}} and {{milestones_text}}.
// settings.templates maps template names to document ids; settings.output_folder_id is where copies go.
// Fixture mode reads gdocs-copy.json and gdocs-batchupdate.json.
import { type Connection, api, fixture, secret } from "../connection.ts";
import type { DocgenAdapter } from "./types.ts";

function flatten(data: Record<string, any>, prefix = "", out: Record<string, string> = {}) {
  for (const [k, v] of Object.entries(data)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) flatten(v, key, out);
    else if (!Array.isArray(v)) out[key] = v === null || v === undefined ? "" : String(v);
  }
  return out;
}

export function googleDocs(conn: Connection): DocgenAdapter {
  return {
    provider: "google_docs",
    async generate(template, data, name) {
      const templateId = conn.settings.templates?.[template];
      if (!templateId) throw new Error(`Google Docs connection has no template "${template}" in settings.templates`);
      const flat = flatten(data);
      const copy = fixture("gdocs-copy.json") ?? await api<any>(`https://www.googleapis.com/drive/v3/files/${templateId}/copy?supportsAllDrives=true`,
        secret(conn, "token"), { method: "POST", body: JSON.stringify({ name, parents: conn.settings.output_folder_id ? [conn.settings.output_folder_id] : undefined }) });
      const requests = Object.entries(flat).map(([k, v]) => ({ replaceAllText: { containsText: { text: `{{${k}}}`, matchCase: true }, replaceText: v } }));
      if (!fixture("gdocs-batchupdate.json"))
        await api(`https://docs.googleapis.com/v1/documents/${copy.id}:batchUpdate`, secret(conn, "token"), { method: "POST", body: JSON.stringify({ requests }) });
      return { link: `https://docs.google.com/document/d/${copy.id}/edit`, name };
    },
  };
}
