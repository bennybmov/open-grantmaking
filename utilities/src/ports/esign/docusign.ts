// DocuSign eSignature REST v2.1.
//   Send:    POST {base_uri}/restapi/v2.1/accounts/{account_id}/envelopes   (status "sent")
//   Status:  GET  {base_uri}/restapi/v2.1/accounts/{account_id}/envelopes/{id}
//   Signed:  GET  {base_uri}/restapi/v2.1/accounts/{account_id}/envelopes/{id}/documents/combined   (PDF)
// settings: base_uri (for example https://na4.docusign.net), account_id. Secret: CONNECTION_<KEY>_TOKEN (OAuth access token).
// Signers place their own signatures (no fixed tabs), so any template works. Fixture mode reads docusign-create.json and docusign-<id>.json.
import { type Connection, api, fixture, secret } from "../connection.ts";
import type { EsignAdapter } from "./types.ts";

export function docusign(conn: Connection): EsignAdapter {
  const base = () => {
    if (!conn.settings.base_uri || !conn.settings.account_id) throw new Error("DocuSign connection needs settings.base_uri and settings.account_id");
    return `${String(conn.settings.base_uri).replace(/\/$/, "")}/restapi/v2.1/accounts/${conn.settings.account_id}`;
  };
  return {
    provider: "docusign",
    async send(e) {
      const fx = fixture("docusign-create.json");
      const res = fx ?? await api<any>(`${base()}/envelopes`, secret(conn, "token"), { method: "POST", body: JSON.stringify({
        emailSubject: e.subject, emailBlurb: e.message, status: "sent",
        documents: [{ documentId: "1", name: e.document.name, fileExtension: e.document.extension, documentBase64: e.document.base64 }],
        recipients: { signers: e.signers.map((s, i) => ({ recipientId: String(i + 1), routingOrder: String(s.order), name: s.name, email: s.email })) } }) });
      return { id: res.envelopeId };
    },
    async status(id) {
      const fx = fixture(`docusign-${id}.json`);
      const env = fx ?? await api<any>(`${base()}/envelopes/${id}`, secret(conn, "token"));
      const status = String(env.status).toLowerCase() as any;
      let pdf: string | null = fx?.signedPdfBase64 ?? null;
      if (status === "completed" && !fx) {
        const r = await fetch(`${base()}/envelopes/${id}/documents/combined`, { headers: { authorization: `Bearer ${secret(conn, "token")}` } });
        if (!r.ok) throw new Error(`DocuSign signed document answered ${r.status}`);
        pdf = Buffer.from(await r.arrayBuffer()).toString("base64");
      }
      return { status, completedAt: env.completedDateTime ?? null, signedPdfBase64: pdf };
    },
  };
}
